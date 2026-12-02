import React, { useState } from 'react';
import {
  FileTextIcon,
  UploadCloudIcon,
  TrashIcon,
  SearchIcon,
  LayersIcon,
  BotIcon,
  AlertCircleIcon,
} from './Icons';
import { uploadDocument, deleteDocument } from '../services/api';

export default function DocumentManager({ documents, setDocuments, onSelectDocForChat }) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadError('');
    try {
      const newDoc = await uploadDocument(file);
      setDocuments((prev) => [newDoc, ...prev]);
      setSelectedDoc(newDoc);
    } catch (err) {
      setUploadError(err?.message || 'Failed to upload and index document');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Remove this document and its vector embeddings?')) return;
    await deleteDocument(id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    if (selectedDoc?.id === id) setSelectedDoc(null);
  };

  const filteredDocs = documents.filter((doc) =>
    doc.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 animate-desk-enter">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium text-ink-primary tracking-tight">
            Documents
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Upload course notes, syllabi, and textbooks for grounded retrieval
          </p>
        </div>

        <label className="h-10 px-4 rounded-lg bg-ink-primary hover:bg-white text-desk-950 font-medium text-sm shadow-inset-top inline-flex items-center gap-2 cursor-pointer transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98] self-start md:self-auto">
          <UploadCloudIcon className="w-4 h-4" />
          <span>{uploading ? 'Indexing file' : 'Upload document'}</span>
          <input
            type="file"
            accept=".pdf,.txt,.md"
            onChange={handleFileUpload}
            disabled={uploading}
            className="hidden"
          />
        </label>
      </div>

      {uploadError && (
        <div className="p-3 rounded-xl bg-semantic-negative/10 border border-semantic-negative/30 text-semantic-negative text-xs flex items-center gap-2">
          <AlertCircleIcon className="w-4 h-4 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Documents List */}
        <div className="lg:col-span-4 space-y-3">
          <div className="relative">
            <SearchIcon className="w-4 h-4 text-ink-muted absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search files"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 bg-desk-950 border border-hairline focus:border-accent rounded-lg pl-9 pr-3 text-xs text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
            />
          </div>

          {documents.length === 0 ? (
            <div className="p-8 text-center bg-desk-800 border border-dashed border-hairline-strong rounded-2xl">
              <FileTextIcon className="w-6 h-6 text-ink-muted mx-auto mb-3" />
              <p className="text-sm text-ink-primary font-medium">No documents yet</p>
              <p className="text-xs text-ink-secondary mt-1">
                Upload a lecture PDF or syllabus to query it in chat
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
                    className={`p-3.5 rounded-xl border cursor-pointer transition-colors duration-150 ease-desk ${
                      isSelected
                        ? 'bg-desk-700 border-hairline-strong border-l-2 border-l-accent shadow-inset-top'
                        : 'bg-desk-800 border-hairline hover:bg-desk-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <FileTextIcon
                          className={`w-4 h-4 shrink-0 ${
                            isSelected ? 'text-accent' : 'text-ink-muted'
                          }`}
                        />
                        <div className="min-w-0">
                          <h3 className="text-xs font-medium text-ink-primary truncate">
                            {doc.name}
                          </h3>
                          <span className="text-xs font-mono tabular-nums text-ink-muted">
                            {doc.size} · {doc.chunksCount} chunks
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => handleDelete(doc.id, e)}
                        className="w-7 h-7 rounded-md flex items-center justify-center text-ink-muted hover:text-semantic-negative hover:bg-desk-950 transition-colors duration-150 ease-desk shrink-0"
                        title="Delete document"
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

        {/* Right Column: Chunk Inspector */}
        <div className="lg:col-span-8">
          {selectedDoc ? (
            <div className="bg-desk-800 border border-hairline rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-hairline pb-4">
                <div>
                  <h2 className="text-lg font-medium text-ink-primary">{selectedDoc.name}</h2>
                  <p className="text-xs text-ink-secondary font-mono tabular-nums mt-0.5">
                    {selectedDoc.chunksCount} indexed chunks
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectDocForChat(selectedDoc.id)}
                  className="h-9 px-3.5 rounded-lg bg-accent hover:bg-accent-hover text-desk-950 text-xs font-medium inline-flex items-center gap-2 transition-colors duration-150 ease-desk active:scale-[0.98] self-start sm:self-auto"
                >
                  <BotIcon className="w-4 h-4" />
                  <span>Ask about this file</span>
                </button>
              </div>

              <div>
                <div className="flex items-center gap-2 mb-3">
                  <LayersIcon className="w-4 h-4 text-ink-muted" />
                  <h3 className="text-xs font-medium text-ink-secondary">
                    Indexed chunks
                  </h3>
                </div>

                <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                  {(selectedDoc.chunks || []).map((chunk, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-desk-950 border border-hairline border-l-2 border-l-accent space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-ink-muted">
                        <span>Chunk {String(idx + 1).padStart(2, '0')}</span>
                      </div>
                      <p className="text-xs font-mono text-ink-primary leading-relaxed">
                        {chunk}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full min-h-[360px] flex flex-col items-center justify-center p-8 bg-desk-800/50 border border-dashed border-hairline-strong rounded-2xl text-center">
              <FileTextIcon className="w-6 h-6 text-ink-muted mb-3" />
              <h3 className="text-sm font-medium text-ink-primary">Select a document</h3>
              <p className="text-xs text-ink-secondary max-w-sm mt-1">
                Choose an uploaded file from the list to inspect its indexed chunks and start a grounded chat
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
