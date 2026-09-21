import React, { useState } from 'react';
import { 
  FileTextIcon, 
  UploadCloudIcon, 
  TrashIcon, 
  SearchIcon, 
  SparklesIcon, 
  LayersIcon, 
  BotIcon 
} from './Icons';
import { uploadDocument, deleteDocument } from '../services/api';

export default function DocumentManager({ documents, setDocuments, onSelectDocForChat }) {
  const [uploading, setUploading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const newDoc = await uploadDocument(file);
      setDocuments((prev) => [newDoc, ...prev]);
    } catch (err) {
      alert('Failed to upload and index document');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to remove this document and its vector embeddings?')) return;
    await deleteDocument(id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    if (selectedDoc?.id === id) setSelectedDoc(null);
  };

  const filteredDocs = documents.filter((doc) =>
    doc.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold text-slate-100">Document Hub & RAG Engine</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-pink-500/20 text-pink-300 border border-pink-500/30">
              PDF / RAG Agent
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Upload course notes, syllabi, and textbooks. Content is chunked and stored in the vector database for grounded Q&A.
          </p>
        </div>

        {/* Upload Button */}
        <label className="relative inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 hover:from-pink-500 hover:to-purple-500 text-white font-medium text-sm shadow-lg shadow-pink-500/25 cursor-pointer transition-all">
          <UploadCloudIcon className="w-5 h-5 mr-2" />
          <span>{uploading ? 'Extracting & Indexing...' : 'Upload Study Document'}</span>
          <input
            type="file"
            accept=".pdf,.txt,.md"
            onChange={handleFileUpload}
            disabled={uploading}
            className="hidden"
          />
        </label>
      </div>

      {/* Main Grid: Document List & Chunk Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Documents List */}
        <div className="lg:col-span-1 space-y-3">
          <div className="relative">
            <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search uploaded files..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder-slate-400 focus:outline-none focus:border-pink-500"
            />
          </div>

          {documents.length === 0 ? (
            <div className="p-8 text-center bg-slate-800/40 border border-dashed border-slate-700 rounded-2xl">
              <FileTextIcon className="w-10 h-10 text-slate-500 mx-auto mb-2" />
              <p className="text-sm text-slate-300 font-medium">No documents yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Upload a lecture PDF or syllabus to enable Retrieval-Augmented Generation.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
              {filteredDocs.map((doc) => {
                const isSelected = selectedDoc?.id === doc.id;
                return (
                  <div
                    key={doc.id}
                    onClick={() => setSelectedDoc(doc)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-slate-800 border-pink-500 shadow-md shadow-pink-500/10'
                        : 'bg-slate-800/40 border-slate-700/70 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center space-x-2.5">
                        <div className="p-2 rounded-lg bg-pink-500/10 text-pink-400 border border-pink-500/20">
                          <FileTextIcon className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-xs font-semibold text-slate-200 truncate max-w-[150px] sm:max-w-[180px]">
                            {doc.name}
                          </h3>
                          <span className="text-[10px] text-slate-400">
                            {doc.size} • {doc.chunksCount} chunks
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={(e) => handleDelete(doc.id, e)}
                        className="text-slate-400 hover:text-red-400 p-1 transition-colors"
                        title="Delete Document"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Chunk Details & Actions */}
        <div className="lg:col-span-2">
          {selectedDoc ? (
            <div className="bg-slate-800/60 border border-slate-700 rounded-2xl p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-700/60 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-100">{selectedDoc.name}</h2>
                  <p className="text-xs text-slate-400">
                    Vectorized into {selectedDoc.chunksCount} semantic chunks • Indexed in Vector Database
                  </p>
                </div>

                <button
                  onClick={() => onSelectDocForChat(selectedDoc.id)}
                  className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-pink-600 to-indigo-600 hover:opacity-95 text-white text-xs font-semibold shadow-md shadow-pink-500/20 transition-all"
                >
                  <BotIcon className="w-4 h-4" />
                  <span>Chat with this Document</span>
                </button>
              </div>

              {/* RAG Vector Chunks Preview */}
              <div>
                <div className="flex items-center space-x-2 mb-3">
                  <LayersIcon className="w-4 h-4 text-pink-400" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Semantic Embedding Chunks (Preview)
                  </h3>
                </div>

                <div className="space-y-3 max-h-[440px] overflow-y-auto pr-2">
                  {(selectedDoc.chunks || []).map((chunk, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 text-xs text-slate-300 leading-relaxed font-mono"
                    >
                      <div className="flex items-center justify-between text-[10px] text-pink-400/80 mb-1 font-sans">
                        <span>Chunk #{idx + 1}</span>
                        <span>Cosine Embeddings Generated</span>
                      </div>
                      <p className="text-slate-200">{chunk}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full min-h-[350px] flex flex-col items-center justify-center p-8 bg-slate-800/20 border border-dashed border-slate-800 rounded-2xl text-center">
              <SparklesIcon className="w-12 h-12 text-slate-600 mb-3" />
              <h3 className="text-base font-semibold text-slate-300">Document Chunk Inspector</h3>
              <p className="text-xs text-slate-500 max-w-sm mt-1">
                Select an uploaded study document from the left to inspect its extracted chunks, vector embeddings, and initiate targeted RAG queries.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
