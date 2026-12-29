import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useAppStore } from '@/store';
import { HOST } from '@/utils/constants.js';

const SocketContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export const useSocket = () => useContext(SocketContext);

// eslint-disable-next-line react/prop-types
export function SocketProvider({ children }) {
    const userId = useAppStore((state) => state.userInfo?.id);
    const [connection, setConnection] = useState(null);

    useEffect(() => {
        if (!userId) return;
        const socket = io(HOST || window.location.origin, { withCredentials: true, autoConnect: false });

        const handleReceiveMessage = (message) => {
            const { selectedChatType, selectedChatData, addMessage, addContactsInDMContacts } = useAppStore.getState();
            if (useAppStore.getState().userInfo?.id !== userId) return;
            if (selectedChatType === 'contact' && selectedChatData &&
                (selectedChatData._id === message.sender._id || selectedChatData._id === message.recipient._id)) {
                addMessage(message);
            }
            addContactsInDMContacts(message);
        };

        const handleReceiveChannelMessage = (message) => {
            const { selectedChatType, selectedChatData, addMessage, addChannelInChannelList } = useAppStore.getState();
            if (useAppStore.getState().userInfo?.id !== userId) return;
            if (selectedChatType === 'channel' && selectedChatData?._id === message.channelId) addMessage(message);
            addChannelInChannelList(message);
        };

        socket.on('receiveMessage', handleReceiveMessage);
        socket.on('receive-channel-message', handleReceiveChannelMessage);
        setConnection({ userId, socket });
        socket.connect();
        return () => {
            socket.off('receiveMessage', handleReceiveMessage);
            socket.off('receive-channel-message', handleReceiveChannelMessage);
            socket.disconnect();
        };
    }, [userId]);

    return <SocketContext.Provider value={connection?.userId === userId ? connection?.socket ?? null : null}>
        {children}
    </SocketContext.Provider>;
}
