import { useRef, useState } from 'react';
import { ArrowLeft, Check, ImagePlus, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import Preferences from '@/components/preferences.jsx';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n.jsx';
import { cn, colors, getColor } from '@/lib/utils';
import { useAppStore } from '@/store';
import { ADD_PROFILE_IMAGE_ROUTE, HOST, REMOVE_PROFILE_IMAGE_ROUTE, UPDATE_PROFILE_ROUTE } from '@/utils/constants';

const colorKeys = ['profile.colorRose', 'profile.colorYellow', 'profile.colorMint', 'profile.colorBlue'];
const inputClass = 'h-12 rounded-2xl bg-card px-4 text-base';

const Profile = () => {
    const navigate = useNavigate();
    const { userInfo, setUserInfo } = useAppStore();
    const { t } = useI18n();
    const [firstName, setFirstName] = useState(userInfo.firstName ?? '');
    const [lastName, setLastName] = useState(userInfo.lastName ?? '');
    const [selectedColor, setSelectedColor] = useState(userInfo.color ?? 0);
    const [errorKey, setErrorKey] = useState('');
    const [busy, setBusy] = useState('');
    const fileInputRef = useRef(null);
    const image = userInfo.image ? `${HOST}/${userInfo.image}` : undefined;
    const initial = Array.from(firstName.trim() || userInfo.email || '?')[0];

    const saveChanges = async (event) => {
        event.preventDefault();
        if (busy) return;
        if (!firstName.trim()) return setErrorKey('profile.firstNameRequired');
        if (!lastName.trim()) return setErrorKey('profile.lastNameRequired');
        setErrorKey('');
        setBusy('save');
        try {
            const response = await apiClient.post(
                UPDATE_PROFILE_ROUTE,
                { firstName: firstName.trim(), lastName: lastName.trim(), color: selectedColor },
                { withCredentials: true },
            );
            if (response.status === 200 && response.data) {
                setUserInfo(response.data);
                toast.success(t('profile.saved'));
                navigate('/chat');
            }
        } catch {
            setErrorKey('profile.saveError');
        } finally {
            setBusy('');
        }
    };

    const goBack = () => {
        if (userInfo.profileSetup) navigate('/chat');
        else toast.error(t('profile.setupRequired'));
    };

    const handleImageChange = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || busy) return;
        const formData = new FormData();
        formData.append('profile-image', file);
        setBusy('upload');
        try {
            const response = await apiClient.post(ADD_PROFILE_IMAGE_ROUTE, formData, { withCredentials: true });
            if (response.data.image) {
                setUserInfo({ ...userInfo, image: response.data.image });
                toast.success(t('profile.imageSaved'));
            }
        } catch {
            toast.error(t('profile.imageSaveError'));
        } finally {
            setBusy('');
        }
    };

    const handleImageDelete = async () => {
        if (busy) return;
        setBusy('remove');
        try {
            const response = await apiClient.delete(REMOVE_PROFILE_IMAGE_ROUTE, { withCredentials: true });
            if (response.status === 200) {
                setUserInfo({ ...userInfo, image: null });
                toast.success(t('profile.imageRemoved'));
            }
        } catch {
            toast.error(t('profile.imageRemoveError'));
        } finally {
            setBusy('');
        }
    };

    return (
        <main className="mx-auto min-h-dvh w-full max-w-[68rem] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                <Button type="button" variant="ghost" className="h-11 gap-2 rounded-full px-3" onClick={goBack}>
                    <ArrowLeft aria-hidden="true" className="size-4" />
                    {t('profile.back')}
                </Button>
                <Preferences />
            </header>

            <section aria-labelledby="profile-title" className="mx-auto mt-9 max-w-[51rem] sm:mt-14">
                <h1 id="profile-title" className="text-4xl font-semibold leading-[1.13] tracking-tight sm:text-5xl">
                    {t(userInfo.profileSetup ? 'profile.title' : 'profile.setupTitle')}
                </h1>
                <p className="mt-3 text-pretty leading-relaxed text-muted-foreground">{t('profile.description')}</p>

                <div className="mt-7 grid gap-7 rounded-[1.75rem] border border-border bg-card p-5 sm:p-8 md:grid-cols-[0.82fr_1fr] md:gap-10">
                    <section aria-labelledby="profile-avatar-title" className="flex min-w-0 flex-col items-start gap-4 border-b border-border pb-6 md:border-b-0 md:border-r md:pb-0 md:pr-8">
                        <Avatar className="size-24 border border-border sm:size-28">
                            {image && <AvatarImage src={image} alt={t('profile.avatar')} className="object-cover" />}
                            <AvatarFallback className={cn(getColor(selectedColor), 'text-3xl font-medium uppercase text-foreground')}>
                                {initial}
                            </AvatarFallback>
                        </Avatar>
                        <div>
                            <h2 id="profile-avatar-title" className="font-semibold">{t('profile.avatar')}</h2>
                            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t('profile.avatarHint')}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={Boolean(busy)}
                                className="h-11 gap-2 rounded-full bg-card"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <ImagePlus aria-hidden="true" className="size-4" />
                                {t(busy === 'upload' ? 'profile.uploading' : image ? 'profile.replaceAvatar' : 'profile.uploadAvatar')}
                            </Button>
                            {image && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    disabled={Boolean(busy)}
                                    className="h-11 gap-2 rounded-full text-destructive hover:text-destructive"
                                    onClick={handleImageDelete}
                                >
                                    <Trash2 aria-hidden="true" className="size-4" />
                                    {t(busy === 'remove' ? 'profile.removing' : 'profile.removeAvatar')}
                                </Button>
                            )}
                        </div>
                        <input
                            ref={fileInputRef}
                            type="file"
                            className="hidden"
                            name="profile-image"
                            accept=".png,.jpg,.jpeg,.svg,.webp"
                            onChange={handleImageChange}
                        />
                    </section>

                    <form className="grid min-w-0 content-start gap-4" onSubmit={saveChanges} noValidate aria-busy={Boolean(busy)}>
                        <label className="grid min-w-0 gap-2 text-sm font-medium">
                            {t('auth.email')}
                            <Input name="email" type="email" autoComplete="email" className={cn(inputClass, 'bg-muted text-muted-foreground')} value={userInfo.email} readOnly />
                        </label>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <label className="grid min-w-0 gap-2 text-sm font-medium">
                                {t('profile.firstName')}
                                <Input name="firstName" autoComplete="given-name" className={inputClass} required value={firstName} onChange={(event) => setFirstName(event.target.value)} />
                            </label>
                            <label className="grid min-w-0 gap-2 text-sm font-medium">
                                {t('profile.lastName')}
                                <Input name="lastName" autoComplete="family-name" className={inputClass} required value={lastName} onChange={(event) => setLastName(event.target.value)} />
                            </label>
                        </div>
                        <fieldset className="mt-1 min-w-0">
                            <legend className="text-sm font-medium">{t('profile.avatarColor')}</legend>
                            <div className="mt-2 flex flex-wrap gap-2.5">
                                {colors.map((color, index) => (
                                    <label key={color} className="cursor-pointer">
                                        <input
                                            className="peer sr-only"
                                            type="radio"
                                            name="avatarColor"
                                            checked={selectedColor === index}
                                            onChange={() => setSelectedColor(index)}
                                            aria-label={t(colorKeys[index])}
                                        />
                                        <span className={cn(color, 'grid size-11 place-items-center rounded-full text-foreground peer-checked:ring-2 peer-checked:ring-ring peer-checked:ring-offset-2 peer-checked:ring-offset-card peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring')}>
                                            {selectedColor === index && <Check aria-hidden="true" className="size-4" />}
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        {errorKey && <p role="alert" className="text-sm text-destructive">{t(errorKey)}</p>}
                        <Button type="submit" disabled={Boolean(busy)} className="mt-3 h-12 rounded-full sm:justify-self-start sm:px-7">
                            {t(busy === 'save' ? 'profile.saving' : 'profile.save')}
                        </Button>
                    </form>
                </div>
            </section>
        </main>
    );
};

export default Profile;
