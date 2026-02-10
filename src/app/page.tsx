'use client';

import React, { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, AlertCircle, CheckCircle2, X, FileSpreadsheet, ArrowRight, Activity, Lock, FileJson, Info } from 'lucide-react';
import { formatTikTokAds, formatTikTokOverview } from '@/lib/formatter';
import { performAnalysis, AnalysisResult } from '@/lib/analyzer';

export default function App() {
  // Formatter State
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [reportType, setReportType] = useState<'ads' | 'overview'>('ads');

  // Analysis State
  const [analysisFiles, setAnalysisFiles] = useState<File[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);

  // Formatter Handlers
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.name.endsWith('.xlsx')) {
      setFile(droppedFile);
      setError(null);
      setSuccess(false);
    } else {
      setError('Please upload a valid .xlsx file');
    }
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setError(null);
      setSuccess(false);
    }
  };

  const handleConvert = async () => {
    if (!file) return;
    setIsProcessing(true);
    setError(null);

    try {
      const buffer = await file.arrayBuffer();
      const result = reportType === 'ads'
        ? formatTikTokAds(buffer)
        : formatTikTokOverview(buffer);

      const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tiktok_${reportType}_canonical_${new Date().getTime()}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setSuccess(true);
      setTimeout(() => setSuccess(false), 5000);
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Analysis Handlers
  const handleAnalysisFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setAnalysisFiles(Array.from(e.target.files));
      setAnalysisError(null);
      setAnalysisResult(null);
    }
  };

  const handleAnalyze = async () => {
    if (analysisFiles.length === 0) return;
    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const jsonContents = await Promise.all(
        analysisFiles.map(async (f) => {
          const text = await f.text();
          return JSON.parse(text);
        })
      );

      const result = performAnalysis(jsonContents);
      setAnalysisResult(result);
    } catch (err: any) {
      setAnalysisError(err.message || "Failed to analyze files.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <main>
      <div className="dual-layout">
        {/* LEFT COLUMN: FORMATTER */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="glass-panel"
        >
          <h1>Marketplace Formatter</h1>
          <p className="subtitle">Transform raw TikTok XLSX reports into deterministic canonical JSON.</p>

          <div className="form-group">
            <label>Marketplace</label>
            <div className="read-only-field" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Lock size={16} style={{ opacity: 0.5 }} />
              TikTok
            </div>
          </div>

          <div className="form-group">
            <label>Report Type</label>
            <select
              className="select-field"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as any)}
            >
              <option value="ads">Ads Campaign Report</option>
              <option value="overview">TikTok Overview Report</option>
            </select>
          </div>

          <div className="form-group">
            <label>XLSX Report File</label>
            <div
              className={`upload-zone ${isDragging ? 'dragging' : ''}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => document.getElementById('file-upload')?.click()}
            >
              <input id="file-upload" type="file" accept=".xlsx" style={{ display: 'none' }} onChange={handleFileChange} />
              <Upload className="upload-icon" />
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                <span style={{ color: 'white', fontWeight: 600 }}>Click to upload</span> or drag and drop
              </p>
            </div>

            <AnimatePresence>
              {file && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="file-info">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <FileSpreadsheet size={16} color="var(--accent-secondary)" />
                    {file.name}
                  </div>
                  <X size={16} style={{ cursor: 'pointer' }} onClick={() => setFile(null)} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button className="button-primary" disabled={!file || isProcessing} onClick={handleConvert}>
            {isProcessing ? 'Processing...' : (
              <>
                Convert to JSON
                <ArrowRight size={18} />
              </>
            )}
          </button>

          <AnimatePresence>
            {error && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="error-message">
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </motion.div>
            )}
            {success && (
              <div style={{ marginTop: '1.5rem', color: 'var(--success)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={18} />
                Download started!
              </div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* RIGHT COLUMN: ANALYSIS */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
          className="glass-panel"
        >
          <h1>Insights Engine</h1>
          <p className="subtitle">
            Upload canonical JSON files to generate data-driven written insights.
          </p>

          <div className="form-group">
            <label>Canonical JSON File(s)</label>
            <div
              className="upload-zone"
              onClick={() => document.getElementById('analysis-upload')?.click()}
            >
              <input
                id="analysis-upload"
                type="file"
                accept=".json"
                multiple
                style={{ display: 'none' }}
                onChange={handleAnalysisFileChange}
              />
              <FileJson className="upload-icon" />
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                <span style={{ color: 'white', fontWeight: 600 }}>Upload JSON files</span> to analyze
              </p>
            </div>

            {analysisFiles.length > 0 && (
              <div style={{ marginTop: '1rem' }}>
                {analysisFiles.map((f, i) => (
                  <div key={i} className="file-info" style={{ marginBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <FileJson size={14} color="var(--accent-primary)" />
                      {f.name}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            className="button-primary"
            disabled={analysisFiles.length === 0 || isAnalyzing}
            onClick={handleAnalyze}
            style={{ marginBottom: '1.5rem' }}
          >
            {isAnalyzing ? 'Analyzing...' : 'Generate Insights'}
          </button>

          <AnimatePresence>
            {analysisError && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="error-message">
                <AlertCircle size={18} />
                <span>{analysisError}</span>
              </motion.div>
            )}

            {analysisResult && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  background: 'rgba(255,255,255,0.03)',
                  borderRadius: '16px',
                  padding: '1.5rem',
                  border: '1px solid var(--card-border)',
                  fontSize: '0.9rem'
                }}
              >
                <div style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Activity size={18} color="var(--accent-secondary)" />
                  <strong style={{ textTransform: 'uppercase', letterSpacing: '1px', fontSize: '0.8rem' }}>
                    Mode: {analysisResult.mode.replace('_', ' ')}
                  </strong>
                </div>

                {analysisResult.disclaimer && (
                  <div style={{ marginBottom: '1.5rem', opacity: 0.6, fontStyle: 'italic', display: 'flex', gap: '8px' }}>
                    <Info size={16} style={{ flexShrink: 0 }} />
                    {analysisResult.disclaimer}
                  </div>
                )}

                <div style={{ marginBottom: '1.5rem' }}>
                  <label style={{ color: 'var(--accent-secondary)' }}>Key Observations</label>
                  <ul style={{ listStyleType: 'none', padding: 0 }}>
                    {analysisResult.observations.map((obs, i) => (
                      <li key={i} style={{ marginBottom: '0.75rem', display: 'flex', gap: '10px' }}>
                        <span style={{ color: 'var(--accent-primary)' }}>&bull;</span>
                        {obs}
                      </li>
                    ))}
                  </ul>
                </div>

                {analysisResult.anomalies.length > 0 && (
                  <div style={{ marginBottom: '1.5rem' }}>
                    <label style={{ color: 'var(--error)' }}>Notable Anomalies</label>
                    <ul style={{ listStyleType: 'none', padding: 0 }}>
                      {analysisResult.anomalies.map((anom, i) => (
                        <li key={i} style={{ marginBottom: '0.75rem', display: 'flex', gap: '10px' }}>
                          <span style={{ color: 'var(--error)' }}>!</span>
                          {anom}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {analysisResult.limitations.length > 0 && (
                  <div style={{ marginBottom: '1.5rem', opacity: 0.7 }}>
                    <label>Data Limitations</label>
                    <ul style={{ listStyleType: 'none', padding: 0, fontSize: '0.8rem' }}>
                      {analysisResult.limitations.map((lim, i) => (
                        <li key={i}>- {lim}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div style={{ paddingTop: '1rem', borderTop: '1px solid var(--card-border)' }}>
                  <label style={{ color: 'var(--success)' }}>Recommended Next Step</label>
                  <p style={{ fontWeight: 500 }}>{analysisResult.nextStep}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      <footer style={{ marginTop: '3rem', color: 'var(--text-muted)', fontSize: '0.75rem', opacity: 0.5 }}>
        v0.1 &bull; Deterministic Formatter &bull; Insight Engine &bull; Stateless
      </footer>
    </main>
  );
}
