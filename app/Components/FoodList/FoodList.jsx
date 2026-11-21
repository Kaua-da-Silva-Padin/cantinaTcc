import { ImageList, ImageListItem, ListSubheader, useMediaQuery, IconButton, CircularProgress } from '@mui/material';
import { FaCartShopping, FaTrash, FaMinus, FaPlus } from 'react-icons/fa6';
import { AdvancedImage } from '@cloudinary/react';
import { Cloudinary } from '@cloudinary/url-gen';
import { useState } from 'react';
import supabase from '../../supabaseClient';
import { useNavigate } from 'react-router';
import { createCloudinaryImage } from '../../utils/cloudinaryImage';

// export async function buyProducts(productName, productQuantity) {
//   const { data, error } = await supabase.rpc('decrement_stock', {
//     product_name: productName,
//     qty: productQuantity
//   });

//   return !error;
// }

export async function registerSale(buyData) {
  const { data, error } = await supabase.rpc('register_sale', {
    payload: buyData
  });

  if (error) {
    console.error('registerSale error:', error);
    return { success: false, error };
  }

  const rpcSale = Array.isArray(data) ? data[0] : data;
  const isLocalSale = buyData.user?.id === null || buyData.user?.id === undefined;
  let saleQuery = supabase.from('sales').select('*');

  if (rpcSale && typeof rpcSale === 'object' && rpcSale.id) {
    saleQuery = saleQuery.eq('id', rpcSale.id);
  } else if (rpcSale && typeof rpcSale === 'object' && rpcSale.verification_code) {
    saleQuery = saleQuery.eq('verification_code', rpcSale.verification_code);
  } else if (typeof data === 'number' || (typeof data === 'string' && /^\d+$/.test(data))) {
    saleQuery = saleQuery.eq('id', data);
  } else if (typeof data === 'string' && data) {
    saleQuery = saleQuery.eq('verification_code', data);
  } else {
    if (isLocalSale) {
      const missingUserError = new Error(
        'Não é possível localizar uma venda local sem um ID de usuário.'
      );
      console.error(missingUserError.message);
      return { success: false, error: missingUserError };
    }

    saleQuery = saleQuery
      .eq('user_id', buyData.user.id)
      .order('bought_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(1);
  }

  const { data: registeredSales, error: selectError } = await saleQuery;
  if (selectError) {
    console.error('Erro ao obter a venda registrada:', selectError);
    return { success: false, error: selectError };
  }

  const sale = Array.isArray(registeredSales) ? registeredSales[0] : registeredSales;
  if (!sale?.id || (!isLocalSale && !sale?.verification_code)) {
    const missingSaleError = new Error(
      isLocalSale
        ? 'A venda local não retornou seu ID.'
        : 'A venda registrada não retornou seu ID ou código de verificação.'
    );
    console.error(missingSaleError.message);
    return { success: false, error: missingSaleError };
  }

  return { success: true, sale };
}

// export async function registerUserNameOnBuy(userName) {
//   const { data, error } = await supabase.rpc('log_user_name_on_buy', {
//     user_name_to_log: userName
//   });

//   return !error;
// }

export default function FoodList({ cartProducts, setCartProducts, setCartPrice, cartPrice, user }) {
    const navigate = useNavigate();
    const [isRegisteringSale, setIsRegisteringSale] = useState(false);
    const cld = new Cloudinary({
        cloud: {
            cloudName: 'dntfculcp'
        }
    })

    const formatPrice = (price) => {
        return price.toFixed(2).replace('.', ',')
    }

    const capitalize = (txt) => {
        if (!txt) return '';
        const firstLetter = txt[0].toUpperCase();
        const rest = txt.slice(1);
        return firstLetter + rest
    }

    const addToCart = (product) => {
        setCartProducts(prev => {
            const existing = prev.find(item => item.title === product.title);

            if (!existing) {
                return [...prev, { ...product, quantity: 1 }];
            }

            return prev.map(item => {
                if (item.title !== product.title) return item;
                if (item.quantity >= item.stock) return item;

                return {
                    ...item,
                    quantity: item.quantity + 1
                };
            });
        });
    };

    const removeFromCart = (product)=> {
        setCartPrice(cartPrice - product.price);

        if (setCartProducts) {
            setCartProducts(prev => prev
                .map(item => {
                    if (item.title !== product.title) return item;
                    // if already 0, keep as is (will be filtered out)
                    if (item.quantity <= 0) return { ...item, quantity: 0 };
                    return { ...item, quantity: item.quantity - 1 };
                })
                .filter(item => item.quantity > 0)
            );
        }
    }
    
    const clearCart = ()=> {
        setCartProducts([]);
        setCartPrice(0);
    };

    const buyCart = async ()=> {
        if (isRegisteringSale) return;
        setIsRegisteringSale(true);

        try {
            const buyData = {
                user: user,
                total_price: cartProducts.reduce((acc, item) => acc + (item.price * item.quantity), 0),
                progress: {
                    preparation: 'in progress',
                    payment: 'waiting'
                },
                products: cartProducts.map((product) => ({
                    id: product.id,
                    qty: product.quantity,
                    price_unit: product.price,
                    price_total: product.price * product.quantity,
                    product_name: product.title,
                }))
            };

            const result = await registerSale(buyData);
            if (!result.success) {
                window.alert('Não foi possível registrar o pedido. Tente novamente.');
                return;
            }

            const purchasedProducts = cartProducts.map((product) => ({ ...product }));
            clearCart();
            navigate('/afterPurchase', {
                state: {
                    cartProducts: purchasedProducts,
                    sale: result.sale
                }
            });
        } catch (error) {
            console.error('Erro ao registrar pedido:', error);
            window.alert('Não foi possível registrar o pedido. Tente novamente.');
        } finally {
            setIsRegisteringSale(false);
        }

    }

    if (!cartProducts || cartProducts.length === 0) {
        return (
            <div className="p-4 text-center">
                <FaCartShopping size={48} style={{ opacity: 0.2 }} />
                <p className="mt-2 text-muted">Seu carrinho está vazio</p>
            </div>
        );
    }

    return (
        <div className="p-2">
            <div className='d-flex flex-column gap-2 overflow-auto' style={{height:'85dvh'}}>
                {cartProducts.map((item, i) => (
                    item.quantity > 0 &&
                    <div
                        className='d-flex rounded p-2 align-items-center'
                        style={{
                            background: 'rgba(255,100,0,.1)',
                            border: '1px solid rgba(255,100,0,.3)'
                        }}
                        key={`${item.title}-${i}`}>
                        <div style={{ width: '60px', height: '60px' }}>
                            <AdvancedImage
                                cldImg={createCloudinaryImage(cld, item.title)} 
                                style={{
                                    width: '100%',
                                    height: '100%',
                                    objectFit: 'contain',
                                }} />
                        </div>
                        <div className="d-flex flex-column ms-3 grow">
                            <h6 className='mb-0 fw-bold' style={{fontSize: '0.9rem'}}>
                                {item.title}
                            </h6>
                            <small className='text-muted'>
                                {item.quantity}x R$ {formatPrice(item.price)}
                            </small>
                            <div className='fw-bold text-success d-flex justify-content-between gap-2'>
                                R$ {formatPrice(item.price * item.quantity)}

                                <div className='d-flex align-items-center gap-2'>
                                    <IconButton
                                    className='text-light bg-success rounded p-2'
                                    style={{ transition: 'all 200ms ease-out' }}
                                    title={`Remover ${item.title} do carrinho`}
                                    onClick={()=>addToCart(item)}>
                                        <FaPlus className='fs-6' />
                                    </IconButton>

                                    <IconButton
                                    className='text-light bg-danger rounded p-2'
                                    style={{ transition: 'all 200ms ease-out' }}
                                    title={`Remover ${item.title} do carrinho`}
                                    onClick={()=>removeFromCart(item)}>
                                        <FaMinus className='fs-6' />
                                    </IconButton>
                                </div>
                            </div>
                            
                        </div>
                    </div>
                ))}
            </div>
            <div className="mt-3 p-2 border-top">
                <div className="d-flex justify-content-between fw-bold fs-6">
                    <span>Total:</span>
                    <span>R$ {formatPrice(cartProducts.reduce((acc, item) => acc + (item.price * item.quantity), 0))}</span>
                </div>
                
                <div className="d-flex justify-content-between gap-2 mt-2">
                    <IconButton
                    className='text-light bg-success rounded p-2'
                    style={{ transition: 'all 200ms ease-out', width: '100%' }}
                    sx={{
                        flex: 1,
                        minWidth: 0,
                        ':active ': {scale: .9}
                        }}
                    title='Comprar'
                        disabled={isRegisteringSale}
                    onClick={buyCart}>
                            {isRegisteringSale
                                ? <CircularProgress size={24} color="inherit" />
                                : <FaCartShopping className='fs-4' />}
                    </IconButton>

                    <IconButton
                    className='text-light bg-danger rounded p-2'
                    style={{ transition: 'all 200ms ease-out', width: '100%' }}
                    sx={{
                        flex: 1,
                        minWidth: 0,
                        ':active ': {scale: .9}
                        }}
                    title='Limpar Carrinho'
                    onClick={clearCart}>
                        <FaTrash className='fs-4' />
                    </IconButton>
                </div>
            </div>
        </div>
    )
}
