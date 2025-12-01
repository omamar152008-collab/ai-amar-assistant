import React, { useState, useEffect, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { BACKGROUND_IMAGE_URL } from './constants';
import { Message, ChatSession, Role, Attachment } from './types';
import { sendMessageStream } from './services/geminiService';
import ChatInterface from './components/ChatInterface';
import { SendIcon, PlusIcon, PhotoIcon, TrashIcon, MenuIcon } from './components/Icon';

const App: React.FC = () => {
  // State
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [attachment, setAttachment] = useState<Attachment | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Load from local storage
  useEffect(() => {
    const saved = localStorage.getItem('amar_ai_sessions');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setSessions(parsed);
        if (parsed.length > 0) {
          setCurrentSessionId(parsed[0].id);
        }
      } catch (e) {
        console.error("Failed to parse sessions", e);
      }
    } else {
      createNewSession();
    }
  }, []);

  // Save to local storage
  useEffect(() => {
    localStorage.setItem('amar_ai_sessions', JSON.stringify(sessions));
  }, [sessions]);

  const currentSession = sessions.find(s => s.id === currentSessionId);
  const messages = currentSession?.messages || [];

  const createNewSession = useCallback(() => {
    const newSession: ChatSession = {
      id: uuidv4(),
      title: 'New Chat',
      messages: [],
      createdAt: Date.now()
    };
    setSessions(prev => [newSession, ...prev]);
    setCurrentSessionId(newSession.id);
    setSidebarOpen(false); // Close sidebar on mobile when creating new chat
  }, []);

  const deleteSession = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setSessions(prev => {
      const filtered = prev.filter(s => s.id !== id);
      if (currentSessionId === id && filtered.length > 0) {
        setCurrentSessionId(filtered[0].id);
      } else if (filtered.length === 0) {
        // Don't create here immediately to avoid render loops, handled by effect or user action
        setCurrentSessionId(null);
      }
      return filtered;
    });
  };

  // Helper to handle file upload
  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        // Split to get just the base64 data part
        const base64Data = base64String.split(',')[1];
        setAttachment({
          mimeType: file.type,
          data: base64Data
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSend = async () => {
    if ((!input.trim() && !attachment) || isLoading || !currentSessionId) return;

    const userMsgId = uuidv4();
    const newMessage: Message = {
      id: userMsgId,
      role: Role.USER,
      text: input,
      attachment: attachment,
      timestamp: Date.now()
    };

    // Optimistic update
    setSessions(prev => prev.map(s => {
      if (s.id === currentSessionId) {
        return {
          ...s,
          messages: [...s.messages, newMessage],
          title: s.messages.length === 0 ? (input.slice(0, 30) || 'Image Chat') : s.title
        };
      }
      return s;
    }));

    setInput('');
    setAttachment(undefined);
    setIsLoading(true);

    try {
      // Stream response
      const modelMsgId = uuidv4();
      
      // Initialize empty model message
      setSessions(prev => prev.map(s => {
        if (s.id === currentSessionId) {
          return {
            ...s,
            messages: [...s.messages, {
              id: modelMsgId,
              role: Role.MODEL,
              text: '',
              timestamp: Date.now()
            }]
          };
        }
        return s;
      }));

      const stream = await sendMessageStream(
        messages, 
        newMessage.text, 
        newMessage.attachment
      );
      
      let fullText = '';
      
      for await (const chunk of stream) {
         // Correct usage: chunk.text is a property, not a method
         const chunkText = chunk.text || ''; 
         fullText += chunkText;
         
         // Update state with chunk
         setSessions(prev => prev.map(s => {
            if (s.id === currentSessionId) {
                const updatedMessages = [...s.messages];
                const lastMsgIndex = updatedMessages.findIndex(m => m.id === modelMsgId);
                if (lastMsgIndex !== -1) {
                    updatedMessages[lastMsgIndex] = {
                        ...updatedMessages[lastMsgIndex],
                        text: fullText
                    };
                }
                return { ...s, messages: updatedMessages };
            }
            return s;
         }));
      }

    } catch (error) {
      console.error("Chat error:", error);
      // Add error message to chat
       setSessions(prev => prev.map(s => {
        if (s.id === currentSessionId) {
          return {
            ...s,
            messages: [...s.messages, {
              id: uuidv4(),
              role: Role.MODEL,
              text: "Sorry, I encountered an error. Please try again.",
              timestamp: Date.now()
            }]
          };
        }
        return s;
      }));
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div 
      className="flex h-screen w-full bg-cover bg-center overflow-hidden relative"
      style={{ backgroundImage: `url(${BACKGROUND_IMAGE_URL})` }}
    >
      {/* Dark Overlay */}
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm z-0"></div>

      <div className="relative z-10 flex w-full h-full max-w-7xl mx-auto md:px-4 md:py-4">
        
        {/* Mobile Sidebar Toggle */}
        <button 
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="md:hidden absolute top-4 left-4 z-50 text-white bg-gray-800 p-2 rounded-md"
        >
          <MenuIcon />
        </button>

        {/* Sidebar */}
        <div className={`
          fixed md:relative inset-y-0 left-0 z-40 w-64 transform transition-transform duration-300 ease-in-out
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0
          bg-gray-900/95 md:bg-gray-900/60 backdrop-blur-md md:rounded-2xl border-r md:border border-white/10 flex flex-col
        `}>
          <div className="p-4 border-b border-white/10 flex items-center justify-between">
             <h2 className="text-xl font-bold text-white tracking-wider">CHATS</h2>
             <button onClick={createNewSession} className="p-2 hover:bg-white/10 rounded-full transition-colors text-primary">
               <PlusIcon />
             </button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-2 space-y-2 custom-scrollbar">
            {sessions.map(session => (
              <div 
                key={session.id}
                onClick={() => {
                  setCurrentSessionId(session.id);
                  setSidebarOpen(false);
                }}
                className={`
                  group flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all duration-200
                  ${currentSessionId === session.id ? 'bg-primary/20 border border-primary/30' : 'hover:bg-white/5 border border-transparent'}
                `}
              >
                <div className="truncate text-sm text-gray-200 font-medium max-w-[80%]">
                  {session.title}
                </div>
                <button 
                  onClick={(e) => deleteSession(e, session.id)}
                  className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-300 p-1 transition-opacity"
                >
                  <TrashIcon />
                </button>
              </div>
            ))}
          </div>

          <div className="p-4 border-t border-white/10 text-center">
             <p className="text-xs text-gray-500 font-mono">Dev by: Ammar Mostafa</p>
          </div>
        </div>

        {/* Main Chat Area */}
        <div className="flex-1 flex flex-col bg-gray-900/40 backdrop-blur-md md:rounded-2xl md:ml-4 border-x md:border border-white/10 relative">
          
          {/* Header */}
          <div className="h-16 border-b border-white/10 flex items-center justify-center md:justify-start px-6 bg-white/5">
             <h3 className="text-lg font-bold text-white">
               {currentSession?.title || 'AI AMAR Assistant'}
             </h3>
          </div>

          {/* Messages */}
          <ChatInterface messages={messages} isLoading={isLoading} />

          {/* Input Area */}
          <div className="p-4 border-t border-white/10 bg-black/40">
             {attachment && (
               <div className="flex items-center gap-2 mb-2 p-2 bg-gray-800 rounded-lg w-fit">
                 <span className="text-xs text-gray-300 truncate max-w-[200px]">Image attached</span>
                 <button onClick={() => setAttachment(undefined)} className="text-red-400 text-xs hover:underline">Remove</button>
               </div>
             )}
             
             <div className="flex items-end gap-2 bg-gray-800/80 p-2 rounded-2xl border border-white/10 focus-within:border-primary/50 transition-colors">
                <label className="p-3 text-gray-400 hover:text-white cursor-pointer transition-colors">
                  <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                  <PhotoIcon />
                </label>
                
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask AI AMAR anything..."
                  className="flex-1 bg-transparent text-white placeholder-gray-500 p-3 outline-none resize-none max-h-32 min-h-[48px] custom-scrollbar"
                  rows={1}
                  dir="auto"
                />
                
                <button 
                  onClick={handleSend}
                  disabled={isLoading || (!input.trim() && !attachment)}
                  className={`
                    p-3 rounded-xl transition-all duration-200
                    ${(input.trim() || attachment) && !isLoading ? 'bg-primary text-white shadow-[0_0_15px_rgba(14,165,233,0.4)] hover:scale-105' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}
                  `}
                >
                  <SendIcon />
                </button>
             </div>
             <p className="text-center text-[10px] text-gray-600 mt-2 font-mono">
               AI AMAR Assistant © 2024 Ammar Mostafa Nofal
             </p>
          </div>
        </div>

      </div>
    </div>
  );
};

export default App;