import {useState} from 'react';
import {LoaderCircle} from 'lucide-react';
import {useI18n} from '@/lib/i18n.jsx';
import {BrowserRouter, Routes, Route, Navigate} from 'react-router-dom';
import Auth from "./pages/auth";
import Chat from './pages/chat';
import Profile from './pages/profile';
import {useAppStore} from './store';
import { useEffect } from 'react';
import { apiClient } from '@/lib/api-client';
import {GET_USER_INFO } from '@/utils/constants';

const PrivateRoute = ({children}) => {
    const {userInfo} = useAppStore();
    const isAuthenticated = !!userInfo;
    return isAuthenticated? children : <Navigate to="/auth" />;
};

const AuthRoute = ({children}) => {
    const {userInfo} = useAppStore();
    const isAuthenticated = !!userInfo;
    return isAuthenticated? <Navigate to="/chat" /> : children  ;
};

const App = () => {
    const {userInfo, setUserInfo} = useAppStore();
    const [loading, setLoading] = useState(true);
    const { t } = useI18n();
 
    useEffect(() => {
        const getUserData = async () => {
            try {
                const response = await apiClient.get(GET_USER_INFO, {
                    withCredentials: true
                });
                if (response.status === 200 && response.data.id){
                    setUserInfo(response.data);
                } else {
                    setUserInfo(undefined);
                }
            } catch {
                setUserInfo(undefined);
            } finally {
                setLoading(false);
            }
        };
        if (!userInfo){
            getUserData();
        } else {
            setLoading(false);
        }
    }, [userInfo, setUserInfo]);

    if (loading){
        return <div role="status" className="flex min-h-dvh items-center justify-center gap-3 text-sm text-muted-foreground"><LoaderCircle className="size-5 animate-spin text-link" aria-hidden="true" />{t('common.loading')}</div>;
    }

    return (
        <BrowserRouter>
            <Routes>
                <Route 
                    path="/auth" 
                    element={
                        <AuthRoute>
                            <Auth />
                        </AuthRoute>
                    } 
                />
                <Route 
                    path="/chat" 
                    element={
                        <PrivateRoute>
                            <Chat />
                        </PrivateRoute>
                        }
                />
                <Route 
                    path="/profile" 
                    element={
                        <PrivateRoute>
                            <Profile />
                        </PrivateRoute>
                    }
                />
                <Route path="*" element={<Navigate to="/auth" />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;