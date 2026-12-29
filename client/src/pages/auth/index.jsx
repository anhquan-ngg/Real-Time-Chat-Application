import { useState } from 'react';
import { ArrowRight, MessageCircle, MessagesSquare } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import Preferences from '@/components/preferences.jsx';
import { apiClient } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n.jsx';
import { useAppStore } from '@/store';
import { LOGIN_ROUTE, SIGNUP_ROUTE } from '@/utils/constants';

const inputClass = 'h-12 rounded-2xl bg-card px-4 text-base';
const tabClass = 'h-11 flex-1 whitespace-normal rounded-full text-sm data-[state=active]:bg-card data-[state=active]:shadow-none';

const Auth = () => {
    const navigate = useNavigate();
    const setUserInfo = useAppStore((state) => state.setUserInfo);
    const { t } = useI18n();
    const [mode, setMode] = useState('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [errorKey, setErrorKey] = useState('');
    const [pending, setPending] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        if (pending) return;
        const signup = mode === 'signup';
        if (!email.trim()) return setErrorKey('auth.emailRequired');
        if (signup && event.currentTarget.elements.email.validity.typeMismatch) return setErrorKey('auth.emailInvalid');
        if (!password) return setErrorKey('auth.passwordRequired');
        if (signup && password !== confirmPassword) return setErrorKey('auth.passwordMismatch');

        setErrorKey('');
        setPending(true);
        try {
            const { data } = await apiClient.post(
                signup ? SIGNUP_ROUTE : LOGIN_ROUTE,
                { email: email.trim(), password },
                { withCredentials: true },
            );
            if (!data.user?.id) {
                setErrorKey(signup ? 'auth.signupError' : 'auth.loginError');
                return;
            }
            setUserInfo(data.user);
            navigate(!signup && data.user.profileSetup ? '/chat' : '/profile');
        } catch (error) {
            const status = error.response?.status;
            if (!signup && (status === 400 || status === 404)) {
                setErrorKey('auth.credentialsError');
            } else {
                setErrorKey(signup ? 'auth.signupError' : 'auth.loginError');
            }
        } finally {
            setPending(false);
        }
    };

    return (
        <main className="mx-auto flex min-h-dvh w-full max-w-[90rem] flex-col gap-5 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
            <header className="flex flex-wrap items-center justify-between gap-3 px-1 py-1">
                <div className="inline-flex items-center gap-2.5 text-base font-semibold tracking-tight">
                    <span className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground">
                        <MessagesSquare aria-hidden="true" className="size-[1.125rem]" strokeWidth={1.75} />
                    </span>
                    Amazing
                </div>
                <Preferences />
            </header>

            <div className="grid flex-1 lg:grid-cols-[1fr_1fr] lg:gap-6">
                <div className="flex items-center justify-center py-8 lg:py-14">
                    <section className="w-full max-w-[26rem]" aria-labelledby="auth-title">
                        <p className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{t('auth.eyebrow')}</p>
                        <h1 id="auth-title" className="text-4xl font-semibold leading-[1.13] tracking-tight sm:text-5xl">{t('auth.title')}</h1>
                        <p className="mt-3 max-w-sm text-pretty leading-relaxed text-muted-foreground">{t('auth.description')}</p>

                        <Tabs
                            className="mt-7"
                            value={mode}
                            onValueChange={(nextMode) => {
                                setMode(nextMode);
                                setErrorKey('');
                            }}
                        >
                            <TabsList aria-label={t('auth.accountActions')} className="flex h-auto w-full rounded-full border border-border bg-muted p-1">
                                <TabsTrigger value="login" className={tabClass} disabled={pending}>{t('auth.login')}</TabsTrigger>
                                <TabsTrigger value="signup" className={tabClass} disabled={pending}>{t('auth.signup')}</TabsTrigger>
                            </TabsList>
                            {['login', 'signup'].map((tab) => {
                                const signup = tab === 'signup';
                                return (
                                    <TabsContent key={tab} value={tab} className="mt-6">
                                        <form className="grid gap-4" onSubmit={submit} noValidate aria-busy={pending}>
                                            <label className="grid gap-2 text-sm font-medium">
                                                {t('auth.email')}
                                                <Input
                                                    name="email"
                                                    type="email"
                                                    autoComplete="email"
                                                    className={inputClass}
                                                    required
                                                    value={email}
                                                    onChange={(event) => setEmail(event.target.value)}
                                                />
                                            </label>
                                            <label className="grid gap-2 text-sm font-medium">
                                                {t('auth.password')}
                                                <Input
                                                    name="password"
                                                    type="password"
                                                    autoComplete={signup ? 'new-password' : 'current-password'}
                                                    className={inputClass}
                                                    required
                                                    value={password}
                                                    onChange={(event) => setPassword(event.target.value)}
                                                />
                                            </label>
                                            {signup && (
                                                <label className="grid gap-2 text-sm font-medium">
                                                    {t('auth.confirmPassword')}
                                                    <Input
                                                        name="confirmPassword"
                                                        type="password"
                                                        autoComplete="new-password"
                                                        className={inputClass}
                                                        required
                                                        value={confirmPassword}
                                                        onChange={(event) => setConfirmPassword(event.target.value)}
                                                    />
                                                </label>
                                            )}
                                            {errorKey && <p role="alert" className="text-sm text-destructive">{t(errorKey)}</p>}
                                            <Button type="submit" disabled={pending} className="mt-1 h-12 w-full gap-2 rounded-full text-sm">
                                                {t(pending ? 'auth.submitting' : signup ? 'auth.signup' : 'auth.login')}
                                                {!pending && <ArrowRight aria-hidden="true" className="size-4" />}
                                            </Button>
                                        </form>
                                    </TabsContent>
                                );
                            })}
                        </Tabs>
                    </section>
                </div>

                <aside className="relative hidden min-w-0 flex-col justify-between overflow-hidden rounded-[2rem] border border-border bg-muted p-10 lg:flex xl:p-14">
                    <div className="relative min-h-[18rem] grow" aria-hidden="true">
                        <div className="absolute left-1/2 top-1/2 size-[18rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-border xl:size-[22rem]" />
                        <div className="absolute left-1/2 top-1/2 size-[13rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-border xl:size-[16rem]" />
                        <div className="absolute inset-0 mx-auto flex w-[min(21rem,100%)] flex-col justify-center gap-4">
                            <div className="flex w-[79%] items-center gap-4 rounded-[1.5rem] rounded-bl-md border border-border bg-card p-4">
                                <div className="grid size-11 shrink-0 place-items-center rounded-full bg-muted">
                                    <MessageCircle className="size-[1.125rem] text-muted-foreground" strokeWidth={1.75} />
                                </div>
                                <div className="grid flex-1 gap-2.5">
                                    <span className="h-1.5 w-[85%] rounded-full bg-border" />
                                    <span className="h-1.5 w-[56%] rounded-full bg-border" />
                                </div>
                            </div>
                            <div className="flex w-[68%] items-center justify-end gap-3 self-end rounded-[1.5rem] rounded-br-md bg-primary p-4 text-primary-foreground">
                                <div className="grid flex-1 justify-items-end gap-2.5">
                                    <span className="h-1.5 w-[85%] rounded-full bg-primary-foreground/50" />
                                    <span className="h-1.5 w-[50%] rounded-full bg-primary-foreground/30" />
                                </div>
                                <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-foreground/15">
                                    <ArrowRight className="size-4" strokeWidth={1.75} />
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="relative mt-8 max-w-sm">
                        <p className="text-2xl font-semibold tracking-tight xl:text-3xl">{t('auth.asideTitle')}</p>
                        <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">{t('auth.asideDescription')}</p>
                    </div>
                </aside>
            </div>
        </main>
    );
};

export default Auth;
