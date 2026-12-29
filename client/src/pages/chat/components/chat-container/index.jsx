import ChatHeader from './chat-header';
import MessageBar from './message-bar';
import MessageContainer from './message-container';
import { useAppStore } from '@/store';

export default function ChatContainer() {
  const chatId = useAppStore((state) => state.selectedChatData._id);
  return (
    <section aria-labelledby="conversation-title" className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <ChatHeader />
      <MessageContainer key={chatId} />
      <MessageBar key={chatId} />
    </section>
  );
}
