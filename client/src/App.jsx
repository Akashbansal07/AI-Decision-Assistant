import { useState } from "react";
import UploadZone from "./components/UploadZone";
import DocumentList from "./components/DocumentList";
import ChatInterface from "./components/ChatInterface";
import { Brain, Upload, MessageSquare } from "lucide-react";

export default function App() {
  const [refresh, setRefresh] = useState(0);
  const [activeDoc, setActiveDoc] = useState(null);
  const [tab, setTab] = useState("upload");

  const handleUploadSuccess = (doc) => {
    setRefresh((r) => r + 1);
    setTimeout(() => {
      setActiveDoc({
        ...doc,
        _id: doc._id || doc.id,
        originalName: doc.filename || doc.originalName,
      });
      setTab("chat");
    }, 800);
  };

  const handleSelectDocument = (doc) => {
    setActiveDoc({
      ...doc,
      _id: doc._id || doc.id,
      originalName: doc.originalName || doc.filename,
    });
    setTab("chat");
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 px-6 py-4
        flex items-center justify-between"
      >
        <div className="flex items-center gap-3">
          <Brain className="text-blue-600" size={28} />
          <div>
            <h1 className="text-xl font-semibold text-gray-900">
              RAG Decision System
            </h1>
            <p className="text-xs text-gray-400">
              Upload · Chunk · Ask · Decide
            </p>
          </div>
        </div>

        <div className="flex bg-gray-100 rounded-xl p-1 gap-1">
          {[
            { key: "upload", label: "Documents", icon: Upload },
            { key: "chat",   label: "Chat",      icon: MessageSquare },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm
                font-medium transition-all
                ${tab === key
                  ? "bg-white text-blue-600 shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
                }`}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 py-8">
        {tab === "upload" && (
          <div className="space-y-8">
            <section>
              <h2 className="text-lg font-semibold text-gray-700 mb-4">
                Upload Document
              </h2>
              <UploadZone onUploadSuccess={handleUploadSuccess} />
            </section>
            <section>
              <h2 className="text-lg font-semibold text-gray-700 mb-4">
                Your Documents
              </h2>
              <DocumentList
                refreshTrigger={refresh}
                onSelectDocument={handleSelectDocument}
              />
            </section>
          </div>
        )}

        {tab === "chat" && (
          <div className="h-[calc(100vh-160px)]">
            {activeDoc ? (
              <ChatInterface document={activeDoc} />
            ) : (
              <div className="h-full flex flex-col items-center
                justify-center text-gray-400 gap-3"
              >
                <MessageSquare size={48} className="opacity-30" />
                <p className="text-lg">No document selected</p>
                <button
                  onClick={() => setTab("upload")}
                  className="text-blue-500 text-sm hover:underline"
                >
                  Go upload a document
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}