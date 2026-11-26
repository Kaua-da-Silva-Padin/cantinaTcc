import { useLocation } from 'react-router';
import { AdvancedImage } from '@cloudinary/react';
import { Cloudinary } from '@cloudinary/url-gen';
import { createCloudinaryImage } from '../../utils/cloudinaryImage';
import {
    Backdrop,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    TextField,
    useMediaQuery
} from '@mui/material';
import { FaClock, FaCartShopping } from 'react-icons/fa6';
import { useCallback, useEffect, useRef, useState } from 'react';
import { sha256, loadLoggedInUser } from '../Login/Login';
import supabase from '../../supabaseClient';

export default function SuccessPurchase() {
    const location = useLocation();
    const [secondsLeft, setSecondsLeft] = useState(10 * 60);
    const [sale, setSale] = useState(location.state?.sale ?? null);
    const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
    const [password, setPassword] = useState('');
    const [paymentLoading, setPaymentLoading] = useState(false);
    const [paymentError, setPaymentError] = useState('');
    const [paymentSuccess, setPaymentSuccess] = useState('');
    const [expirationStatus, setExpirationStatus] = useState('idle');
    const [expirationError, setExpirationError] = useState('');
    const expirationAttemptRef = useRef(null);

    useEffect(() => {
        if (secondsLeft <= 0 || sale?.progress?.payment !== 'waiting') return;

        const timerId = setInterval(() => {
            setSecondsLeft((prev) => Math.max(0, prev - 1));
        }, 1000);

        return () => clearInterval(timerId);
    }, [sale?.progress?.payment, secondsLeft]);

    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    const displayMins = String(mins).padStart(2, '0');
    const displaySecs = String(secs).padStart(2, '0');

    const cld = new Cloudinary({
        cloud: {
            cloudName: 'dntfculcp'
        }
    })


    const formatPrice = (price) => {
        return Number(price).toFixed(2).replace('.', ',')
    }

    const isMobile = useMediaQuery('(max-width: 768px)');

    const cartProducts = location.state?.cartProducts || undefined;

    const getTotalPrice = ()=> {
        let totalPrice = 0;
        cartProducts.map((product)=>{
            totalPrice += product.price * product.quantity;
        });
        return formatPrice(totalPrice);
    }

    const verificationCode = sale?.verification_code ?? '—';

    const cancelExpiredSale = useCallback(async () => {
        if (
            !sale?.id
            || sale.progress?.payment !== 'waiting'
            || expirationAttemptRef.current === sale.id
        ) return;

        expirationAttemptRef.current = sale.id;
        setExpirationStatus('loading');
        setExpirationError('');

        try {
            const { data: currentSale, error: lookupError } = await supabase
                .from('sales')
                .select('progress, cancellation_msg')
                .eq('id', sale.id)
                .maybeSingle();

            if (lookupError) throw lookupError;
            if (!currentSale) throw new Error('O pedido não foi encontrado.');

            if (currentSale.progress?.payment !== 'waiting') {
                setSale((previous) => previous?.id === sale.id
                    ? { ...previous, ...currentSale }
                    : previous);
                setExpirationStatus('not-waiting');
                return;
            }

            const { error } = await supabase.rpc('cancel_sale', {
                prd_sale_id: sale.id,
                prd_cancellation_msg: 'Tempo excedido'
            });

            if (error) throw error;

            setSale((previous) => previous?.id === sale.id
                ? {
                    ...previous,
                    progress: { ...previous.progress, preparation: 'canceled' },
                    cancellation_msg: 'Tempo excedido'
                }
                : previous);
            setExpirationStatus('cancelled');
        } catch (error) {
            console.error('Erro ao cancelar pedido após expiração:', error);
            expirationAttemptRef.current = null;
            setExpirationError(error?.code ?? error?.message ?? 'UNKNOWN');
            setExpirationStatus('error');
        }
    }, [sale]);

    useEffect(() => {
        if (secondsLeft <= 0 && sale?.progress?.payment === 'waiting') {
            void cancelExpiredSale();
        }
    }, [cancelExpiredSale, sale?.progress?.payment, secondsLeft]);

    const updatePayment = async (paymentMethod, verifyPassword = false) => {
        if (paymentLoading) return;
        if (!sale?.id) {
            setPaymentError('Não foi possível localizar o pedido para atualizar o pagamento.');
            return;
        }
        if (sale.progress?.payment === 'paid') return;

        setPaymentLoading(true);
        setPaymentError('');
        setPaymentSuccess('');

        try {
            if (paymentMethod === 'paid') {
                const currentUser = loadLoggedInUser();
                if (!currentUser?.id) {
                    setPaymentError('Usuário não autenticado.');
                    return;
                }

                if (!verifyPassword) {
                    setPasswordDialogOpen(true);
                    return;
                }

                const hashedPassword = await sha256(password.trim());
                const { data: users, error: userError } = await supabase
                    .from('users')
                    .select('id')
                    .eq('id', currentUser.id)
                    .eq('password', hashedPassword)
                    .limit(1);

                if (userError) throw userError;
                if (!users?.length) {
                    setPaymentError('Senha incorreta.');
                    return;
                }
            }

            const progress = {
                ...(sale.progress ?? {}),
                payment: paymentMethod
            };
            const { data: updatedSales, error } = await supabase
                .from('sales')
                .update({ progress })
                .eq('id', sale.id)
                .select('*')
                .limit(1);

            if (error) throw error;
            if (!updatedSales?.[0]) {
                throw new Error('O pedido não foi atualizado.');
            }

            setSale(updatedSales[0]);
            setPasswordDialogOpen(false);
            setPassword('');
            setPaymentSuccess(
                paymentMethod === 'paid'
                    ? 'Pagamento online registrado com sucesso!'
                    : 'Pagamento no local registrado com sucesso!'
            );
        } catch (error) {
            console.error('Erro ao atualizar pagamento:', error);
            setPaymentError('Não foi possível registrar o pagamento. Tente novamente.');
        } finally {
            setPaymentLoading(false);
        }
    };

    const paymentTimeExpired = secondsLeft <= 0 && sale?.progress?.payment === 'waiting';

    return(
        paymentTimeExpired ?
        <div className="d-flex align-items-center flex-column m-4">
            <h1 className="text-center">
                Limite de tempo para pagar excedido!
            </h1>
            {expirationStatus === 'cancelled' ? (
                <>
                    <h2>Sua compra foi cancelada!</h2>
                    <p>Motivo: Tempo excedido</p>
                </>
            ) : expirationStatus === 'error' ? (
                <>
                    <p className="text-danger text-center fw-bold" role="alert">
                        Não foi possível cancelar o pedido automaticamente. Erro: {expirationError}
                    </p>
                    <Button variant="contained" color="error" onClick={cancelExpiredSale}>
                        Tentar novamente
                    </Button>
                </>
            ) : (
                <div className="d-flex align-items-center gap-2" role="status" aria-live="polite">
                    <CircularProgress size={24} />
                    <span>Cancelando pedido...</span>
                </div>
            )}
        </div>
        : cartProducts && cartProducts.length > 0 ? 
        <div className="d-flex align-items-center flex-column m-4">
            
            <div className="rounded-2 m-2 p-2 border-darken">
            <h2>
                Pagar <b className="text-success">R${getTotalPrice()}</b> para Marcos da cantina
            </h2>
            <hr />
            <div className="d-flex justify-content-center align-items-center">
                <img
                src={`https://api.qrserver.com/v1/create-qr-code/?data=${encodeURIComponent(String(verificationCode))}&size=300x300&charset-source=UTF-8`}
                alt="QR Code" />
            </div>
            <hr />
            <h2 className='text-center'>
                Código da compra:
                <br />
                <b>
                    {verificationCode}
                </b>
            </h2>
            <hr />
            <h1 className={`text-center ${displayMins <= 5 ? 'text-danger' : 'text-success'}`}>
                <FaClock className="me-2" />
                {displayMins}:{displaySecs}
            </h1>
            {paymentError && (
                <p className="text-danger text-center fw-bold" role="alert">{paymentError}</p>
            )}
            {paymentSuccess && (
                <p className="text-success text-center fw-bold" role="status">{paymentSuccess}</p>
            )}
            <div className="d-flex justify-content-center gap-2 mt-2">
                <Button
                    variant="contained"
                    color="success"
                    disabled={paymentLoading || sale?.progress?.payment === 'paid'}
                    onClick={() => updatePayment('paid')}
                >
                    Pagar
                </Button>
                <Button
                    variant="contained"
                    sx={{
                        backgroundColor: '#2589e8',
                        '&:hover': { backgroundColor: '#1f75c7' }
                    }}
                    disabled={paymentLoading || ['local', 'paid'].includes(sale?.progress?.payment)}
                    onClick={() => updatePayment('local')}
                >
                    Pagar no local
                </Button>
            </div>
            </div>

            <h1 className="w-100 m-2 border-darken p-2 rounded-2">
                <FaCartShopping className='me-2'/>
                Sua Compra:
            </h1>
            
            <ul
            className="list-group gap-2 m-3 overflow-auto"
            style={{
                width: '95dvw',
                height: isMobile ? '62dvh' : '65dvh',
            }}
            >
            {cartProducts.map((product, i) => (
                <li
                key={i}
                className="list-group-item bg-new-orange rounded-2 border-darken d-flex flex-row align-items-center p-2"
                >
                <AdvancedImage
                    cldImg={createCloudinaryImage(cld, product.title)}
                    style={{
                    width: '120px',
                    height: '120px',
                    objectFit: 'contain',
                    flexShrink: 0,
                    }}
                    className="me-4 rounded-2 bg-light"
                />
                <details>
                    <summary className="fs-2 fw-bold">
                    {`${product.quantity}x ${product.title}`}
                    </summary>
                    <h5>
                    Unidade: R$ {formatPrice(product.price)}
                    <br />
                    Total: R$ {formatPrice(product.price * product.quantity)}
                    </h5>
                </details>
                </li>
            ))}
            </ul>

            <h2 className="text-success text-center fw-bold my-3">
            Total: R$ {getTotalPrice()}
            </h2>
            <Dialog
                open={passwordDialogOpen}
                onClose={paymentLoading ? undefined : () => setPasswordDialogOpen(false)}
                fullWidth
                maxWidth="xs"
            >
                <DialogTitle>Confirmar pagamento</DialogTitle>
                <DialogContent>
                    <TextField
                        autoFocus
                        margin="dense"
                        label="Senha do usuário"
                        type="password"
                        fullWidth
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && password.trim()) {
                                updatePayment('paid', true);
                            }
                        }}
                        error={Boolean(paymentError)}
                        helperText={paymentError}
                    />
                </DialogContent>
                <DialogActions>
                    <Button
                        onClick={() => setPasswordDialogOpen(false)}
                        disabled={paymentLoading}
                    >
                        Cancelar
                    </Button>
                    <Button
                        variant="contained"
                        onClick={() => updatePayment('paid', true)}
                        disabled={paymentLoading || !password.trim()}
                    >
                        Confirmar
                    </Button>
                </DialogActions>
            </Dialog>
            <Backdrop
                open={paymentLoading}
                sx={{ color: '#fff', zIndex: (theme) => theme.zIndex.modal + 1 }}
            >
                <CircularProgress color="inherit" aria-label="Atualizando pagamento" />
                <span className="ms-3">Atualizando pagamento...</span>
            </Backdrop>
        </div>
        : 
        <div className="d-flex align-items-center flex-column m-4">
            <h1 className="text-center">
            Nenhum produto encontrado no carrinho!
            </h1>
        </div>
    )
}