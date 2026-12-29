export const createChatSlice = (set, get) => ({
    selectedChatType: undefined,
    selectedChatData: undefined,
    selectedChatMessages: [],
    directMessagesContacts: [],
    isUploading: false,
    isDownloading: false,
    fileUploadProgress: 0,
    fileDownloadProgress: 0,
    channels: [],
    setChannels: (channels) => set({channels}),
    setIsUploading: (isUploading) => set({isUploading}),
    setIsDownloading: (isDownloading) => set({isDownloading}),
    setFileUploadProgress: (fileUploadProgress) => set({fileUploadProgress}),
    setFileDownloadProgress: (fileDownloadProgress) => set({fileDownloadProgress}),
    setSelectedChatType: (selectedChatType) => set({selectedChatType}),
    setSelectedChatData: (selectedChatData) => set({selectedChatData}),
    setSelectedChatMessages: (selectedChatMessages) => set({selectedChatMessages}),
    setDirectMessagesContacts: (directMessagesContacts) => set({directMessagesContacts}),
    addChannel: (channel) => {
        const channels = get().channels;
        set({channels: [channel, ...channels]});
    },
    removeChannel: (channel) => {
        const channels = get().channels;
        const newChannels = channels.filter((c) => c !== channel);
        set({channels: newChannels});
    },
    closeChat: () =>
        set({
            selectedChatType: undefined,
            selectedChatData: undefined,
            selectedChatMessages: [],
        }),
    addMessage: (message) => {
        const selectedChatMessages = get().selectedChatMessages;
        const selectedChatType = get().selectedChatType;

        set({
            selectedChatMessages: [
                ...selectedChatMessages,
                {
                    ...message,
                    recipient: selectedChatType === "channel" ? message.recipient : message.recipient._id,
                    sender: selectedChatType === "channel" ? message.sender : message.sender._id,
                },
            ]
        })
    },
    addChannelInChannelList: (message) => {
        const channels = get().channels;
        const data = channels.find(channel => channel._id === message.channelId);
        const index = channels.findIndex(channel => channel._id === message.channelId);
        if (index !== -1 && index !== undefined) {
            channels.splice(index, 1);
            channels.unshift(data);
        }
        set({channels: channels});
    },
    addContactsInDMContacts: (message) => {
        const userId = get().userInfo.id;
        const contact = message.sender._id === userId ? message.recipient : message.sender;
        if (!contact?._id) return;
        const dmContacts = get().directMessagesContacts;
        const existing = dmContacts.find(({ _id }) => _id === contact._id);
        const lastMessageTime = Math.max(Date.parse(existing?.lastMessageTime) || 0, Date.parse(message.timestamp) || 0);
        set({directMessagesContacts: [
            { ...existing, ...contact, lastMessageTime: lastMessageTime ? new Date(lastMessageTime).toISOString() : undefined },
            ...dmContacts.filter(({ _id }) => _id !== contact._id),
        ]});
    }
});