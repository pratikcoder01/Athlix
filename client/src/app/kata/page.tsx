'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { 
  Upload, Camera, Play, Pause, ChevronRight, Activity,
  RotateCcw, Sparkles, AlertTriangle, Shield, CheckCircle, Zap, Clock,
  ChevronLeft, BarChart3, ShieldAlert, Award, Video
} from 'lucide-react';

import Navbar from '../../components/shared/Navbar';
import { useAuthStore } from '../../store/authStore';
import Footer from '../../components/shared/Footer';
import { GlassCard } from '../../components/shared/GlassCard';
import { AnimatedBadge } from '../../components/shared/AnimatedBadge';
import { VideoOverlay } from '../../components/kata/VideoOverlay';
import FrameInspector from '../../components/kata/FrameInspector';
import { WebcamRecorder } from '../../components/kata/WebcamRecorder';
import LiveAnalysis from '../../components/kata/LiveAnalysis';
import FileAnalysis from '../../components/kata/FileAnalysis';
import {getVideoServiceAvailability} from '../../lib/cvAvailability';

import {
  ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, 
  PolarRadiusAxis, Radar, LineChart, Line, XAxis, YAxis, 
  CartesianGrid, Tooltip, Legend
} from 'recharts';

export default function KataAnalyzerPage() {
  const [analysisMode, setAnalysisMode] = useState<'upload' | 'live'>('upload');
  const [fileProcessing,setFileProcessing]=useState<'device'|'server'>('device');
  const [serverAvailability,setServerAvailability]=useState<'checking'|'available'|'unavailable'>('checking');
  const [deviceSelection,setDeviceSelection]=useState<{file:File;owner:string|undefined}|null>(null);
  const token = useAuthStore(state => state.token);
  const accountId = useAuthStore(state => state.user?.id);
  const submissionId = useRef<string | null>(null);
  const uploadRequest = useRef<AbortController | null>(null);
  const selectedFileOwner=useRef<string|undefined>(undefined);
  const [consent, setConsent] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [showWebcam, setShowWebcam] = useState<boolean>(false);
  
  // Analysis States
  const [taskId, setTaskId] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'processing' | 'completed' | 'failed'>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [progressMsg, setProgressMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  // Playback Control States
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSkeleton, setShowSkeleton] = useState<boolean>(true);
  const [showAngles, setShowAngles] = useState<boolean>(true);
  const [videoDimensions, setVideoDimensions] = useState({ width: 640, height: 360 });

  const BACKEND_URL = `${(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000').replace(/\/$/, '')}/api/cv`;
  const consumeDeviceSelection=useCallback(()=>setDeviceSelection(null),[]);

  useEffect(()=>{
    if(!token){setServerAvailability('unavailable');return;}
    const controller=new AbortController();let active=true;setServerAvailability('checking');
    void getVideoServiceAvailability(BACKEND_URL,token,AbortSignal.any([controller.signal,AbortSignal.timeout(5000)])).then(available=>{if(active)setServerAvailability(available?'available':'unavailable');});
    return()=>{active=false;controller.abort();};
  },[token,BACKEND_URL]);

  useEffect(() => {
    return () => { if (videoUrl) URL.revokeObjectURL(videoUrl); };
  }, [videoUrl]);

  useEffect(() => {
    // Never retain another signed-in account's video/result workspace.
    uploadRequest.current?.abort();
    submissionId.current = null;
    selectedFileOwner.current=undefined;setDeviceSelection(null);setFileProcessing('device');
    setSelectedFile(null); setVideoUrl(null); setTaskId(null); setResult(null);
    setStatus('idle'); setConsent(false); setErrorMsg(null); setShowWebcam(false);
    return () => uploadRequest.current?.abort();
  }, [accountId]);

  const chooseFile = (file: File) => {
    if (file.size === 0 || file.size > 25 * 1024 * 1024) {
      setErrorMsg('Choose a non-empty video of 25 MB or less.');
      return;
    }
    if (!/\.(mp4|mov|avi|webm)$/i.test(file.name)) {
      setErrorMsg('Use MP4, MOV, AVI or WebM format.');
      return;
    }
    setSelectedFile(file);
    selectedFileOwner.current=useAuthStore.getState().user?.id;
    submissionId.current = crypto.randomUUID();
    setVideoUrl(URL.createObjectURL(file));
    setConsent(false);
    setErrorMsg(null);
  };
  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.[0]) chooseFile(event.target.files[0]);
  };
  const handleDragOver = (event: React.DragEvent) => event.preventDefault();
  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    if (event.dataTransfer.files[0]) chooseFile(event.dataTransfer.files[0]);
  };
  const handleWebcamComplete = (blob: Blob) => {
    const type = blob.type.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
    chooseFile(new File([blob], `recorded_kata.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type }));
    setShowWebcam(false);
  };

  // Start analysis by sending file to FastAPI
  const triggerAnalysis = async () => {
    if (!selectedFile) return;
    if(serverAvailability!=='available'){setStatus('failed');setErrorMsg('Server analysis is unavailable. Use on-device analysis for this video.');return;}
    if (!token || !consent) {
      setErrorMsg('Sign in and consent to server-side processing before analysis.');
      return;
    }
    setErrorMsg(null);
    const submittingAccount = useAuthStore.getState().user?.id;
    uploadRequest.current?.abort();
    const controller = new AbortController(); uploadRequest.current = controller;

    setStatus('uploading');
    setProgress(5);
    setProgressMsg('Uploading video to processing pipeline...');

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('consent', 'true');
    if (!submissionId.current) submissionId.current = crypto.randomUUID();
    formData.append('requestId', submissionId.current);

    try {
      const response = await fetch(`${BACKEND_URL}/analyze`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]),
      });

      if (!response.ok) {
        const errorData = await response.json();
        if(!controller.signal.aborted&&useAuthStore.getState().user?.id===submittingAccount&&response.status===503&&(errorData.code==='CV_NOT_CONFIGURED'||/not configured/i.test(errorData.message||'')))setServerAvailability('unavailable');
        throw new Error(errorData.message || 'Failed to start video processing');
      }

      const data = await response.json();
      if (controller.signal.aborted || useAuthStore.getState().user?.id !== submittingAccount) return;
      if (typeof data.task_id !== 'string' || !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(data.task_id)) throw new Error('The analysis service returned an unexpected job identifier. Please retry.');
      setTaskId(data.task_id);
      setStatus('processing');
      setProgress(10);
      setProgressMsg('Video uploaded. Beginning frame extraction...');
    } catch (err: any) {
      if (controller.signal.aborted || useAuthStore.getState().user?.id !== submittingAccount) return;
      console.error(err);
      setStatus('failed');
      setErrorMsg(err.message || 'The video service is unavailable. Please try again later.');
    }
  };

  // Poll serially, stop on logout/navigation, and bound lost-job recovery time.
  useEffect(() => {
    if (!taskId || status !== 'processing' || !token) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const started = Date.now();
    const poll = async () => {
      try {
        if (Date.now() - started > 4 * 60_000) throw new Error('Analysis timed out. Please retry with a shorter clip.');
        const response = await fetch(`${BACKEND_URL}/status/${taskId}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Analysis status is unavailable.');
        if (stopped) return;
        if (data.status === 'completed') {
          setResult(data.result);
          setStatus('completed');
          setProgress(100);
        } else if (data.status === 'failed') {
          submissionId.current = null; // An explicit retry starts a fresh job.
          setStatus('failed');
          setErrorMsg(data.error || 'Pose analysis failed.');
        } else {
          setProgress(data.progress ?? 0);
          setProgressMsg(data.message || 'Processing visible body landmarks...');
          timer = setTimeout(poll, 1500);
        }
      } catch (error) {
        if (!stopped) {
          setStatus('failed');
          setErrorMsg(error instanceof Error ? error.message : 'Lost connection to the analysis service.');
        }
      }
    };
    timer = setTimeout(poll, 1500);
    return () => { stopped = true; clearTimeout(timer); controller.abort(); };
  }, [taskId, status, token, BACKEND_URL]);

  // Video playback timeupdate handler
  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  // Video loaded metadata -> read dimensions
  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setVideoDimensions({
        width: videoRef.current.clientWidth,
        height: videoRef.current.clientHeight
      });
    }
  };

  // Handle video resize
  useEffect(() => {
    const handleResize = () => {
      handleLoadedMetadata();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Jump to specific time in video
  const jumpToTime = (time: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = time;
      setCurrentTime(time);
      if (!isPlaying) {
        videoRef.current.play();
        setIsPlaying(true);
      }
    }
  };

  // Slow motion rate control
  const changeSpeed = (rate: number) => {
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
      setPlaybackRate(rate);
    }
  };

  // Frame scrubbing (-1 or +1 frame approximation: ~0.033s at 30fps)
  const stepFrame = (direction: 'prev' | 'next') => {
    if (videoRef.current) {
      videoRef.current.pause();
      setIsPlaying(false);
      const frameTime = 1 / (result?.fps || 30);
      const newTime = direction === 'next' 
        ? Math.min(videoRef.current.duration, videoRef.current.currentTime + frameTime)
        : Math.max(0, videoRef.current.currentTime - frameTime);
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
    }
  };

  const togglePlayback = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  // Reset page state
  const resetAnalyzer = () => {
    submissionId.current = null;
    selectedFileOwner.current=undefined;
    if (taskId && token && ['completed', 'failed'].includes(status)) {
      void fetch(`${BACKEND_URL}/status/${taskId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
    }
    setConsent(false);
    setSelectedFile(null);
    setVideoUrl(null);
    setTaskId(null);
    setStatus('idle');
    setProgress(0);
    setProgressMsg('');
    setErrorMsg(null);
    setResult(null);
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const useDeviceAnalysis=()=>{
    if(fileProcessing==='device')return;
    const file=selectedFileOwner.current===accountId?selectedFile:null;
    setDeviceSelection(file?{file,owner:accountId}:null);
    uploadRequest.current?.abort();videoRef.current?.pause();setShowWebcam(false);
    resetAnalyzer();setFileProcessing('device');
  };

  // Generate Recharts Line data (sampled every 10 frames to avoid lag)
  const getLineData = () => {
    if (!result || !result.frames) return [];
    return result.frames
      .filter((frame: any, idx: number) => idx % 8 === 0 && frame.metrics?.velocities)
      .map((f: any) => {
        const velocities = f.metrics?.velocities || { left_wrist: 0, right_wrist: 0 };
        const peakSpeed = Math.max(velocities.left_wrist, velocities.right_wrist);
        return {
          time: f.timestamp,
          Speed: peakSpeed,
          Sway: f.metrics?.balance_sway || 0,
          LKnee: f.metrics?.angles?.left_knee ?? null,
          RKnee: f.metrics?.angles?.right_knee ?? null
        };
      });
  };

  return (
    <div className="min-h-screen bg-background text-text-primary flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-16">
        <nav aria-label="Analysis mode" className="mb-5 flex flex-wrap gap-3">
          <button type="button" aria-pressed={analysisMode==='live'} onClick={()=>{setShowWebcam(false);videoRef.current?.pause();setAnalysisMode('live');}} className="min-h-11 rounded border border-border px-5 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-accent">Live Analysis</button>
          <button type="button" aria-pressed={analysisMode==='upload'} onClick={()=>setAnalysisMode('upload')} className="min-h-11 rounded border border-border px-5 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-accent">Upload Analysis</button>
        </nav>
        {analysisMode==='live' && <LiveAnalysis />}
        {analysisMode==='upload'&&<div className="mb-5"><div role="group" aria-label="Video processing location" className="flex flex-wrap gap-3"><button type="button" aria-pressed={fileProcessing==='device'} className="min-h-11 rounded border border-border px-4 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-accent" onClick={useDeviceAnalysis}>On this device</button><button type="button" aria-pressed={fileProcessing==='server'} disabled={serverAvailability!=='available'} className="min-h-11 rounded border border-border px-4 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50" onClick={()=>setFileProcessing('server')}>Server analysis</button></div><p role="status" className="mt-2 text-sm text-text-secondary">{serverAvailability==='available'?'On-device analysis keeps your video in this browser. Server analysis sends it to the configured processor after sign-in and consent.':serverAvailability==='checking'?'On-device analysis is ready. Checking server availability…':'On-device analysis is ready. Server analysis is currently unavailable; use On this device to analyze your video.'}</p></div>}
        {analysisMode==='upload'&&fileProcessing==='device'&&<FileAnalysis initialFile={deviceSelection?.owner===accountId?deviceSelection?.file:null} onInitialFileConsumed={consumeDeviceSelection}/>}
        <div hidden={analysisMode!=='upload'||fileProcessing!=='server'}>
        
        {/* Page Title Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <AnimatedBadge variant="default">
                2D pose heuristics
              </AnimatedBadge>
              <AnimatedBadge variant="warning">
                Experimental
              </AnimatedBadge>
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">
              Karate Kata Analyzer
            </h1>
            <p className="text-text-secondary mt-1">
              Upload or record your movement patterns. Get sampled body pose feedback, joint angles and experimental movement metrics.
            </p>
          </div>

          {status === 'completed' && (
            <button 
              onClick={resetAnalyzer}
              className="flex items-center gap-2 px-5 py-2.5 bg-secondary text-text-primary rounded-xl font-semibold hover:bg-secondary/80 transition-colors border border-border"
            >
              <RotateCcw className="w-4 h-4" />
              Analyze New Video
            </button>
          )}
        </div>

        {/* --- STATE 1: UPLOAD AND RECORD --- */}
        {status === 'idle' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            
            {/* Upload Box */}
            <div className="lg:col-span-2">
              <GlassCard 
                className="h-full flex flex-col items-center justify-center border-dashed border-2 border-border hover:border-accent/40 transition-colors relative min-h-[350px]"
                padding="lg"
                onDragOver={handleDragOver}
                onDrop={handleDrop}
              >
                <input 
                  type="file" 
                  id="video-upload-input" 
                  accept="video/mp4,video/mov,video/avi,video/webm" 
                  onChange={handleFileChange}
                  className="hidden" 
                />
                
                <Upload className="w-12 h-12 text-text-tertiary mb-4 animate-pulse" />
                <h3 className="text-lg font-bold mb-2">Drag and drop your Kata video</h3>
                <p className="text-sm text-text-secondary text-center max-w-sm mb-6">
                  Supports MP4, MOV, AVI, or WebM format. Maximum 25 MB, 60 seconds, 1080p and 60 fps.
                </p>

                <label 
                  htmlFor="video-upload-input"
                  className="px-6 py-3 bg-accent text-accent-ink rounded-md font-bold cursor-pointer hover:bg-accent-hover transition-colors text-sm"
                >
                  Select Video File
                </label>
              </GlassCard>
            </div>

            {/* Webcam / Quick Recorder Box */}
            <div>
              <GlassCard className="h-full flex flex-col justify-between" padding="md">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/20 flex items-center justify-center mb-4">
                    <Camera className="w-5 h-5 text-accent" />
                  </div>
                  <h3 className="text-lg font-bold mb-2">Webcam Live Recording</h3>
                  <p className="text-sm text-text-secondary mb-4 leading-relaxed">
                    Record your form directly from your laptop or PC webcam. Athlix will automatically start a 3-second countdown to let you step back into frame.
                  </p>
                  
                  <div className="bg-surface/50 border border-border rounded-xl p-3 flex items-start gap-2.5 mb-6 text-xs text-text-secondary">
                    <Shield className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                    <span>Your clip is uploaded to the ATHLIX analysis server. The temporary video is deleted after processing; results expire after 15 minutes. No video or metrics are sent to an external AI provider.</span>
                  </div>
                </div>

                <button
                  onClick={() => setShowWebcam(true)}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-secondary text-text-primary rounded-xl font-bold border border-border hover:bg-surface transition-all duration-200"
                >
                  <Video className="w-5 h-5 text-accent" />
                  Record via Webcam
                </button>
              </GlassCard>
            </div>

            {/* Selected File Confirmation */}
            {selectedFile && (
              <div className="col-span-1 lg:col-span-3 mt-4">
                <GlassCard className="flex flex-col sm:flex-row sm:items-center justify-between gap-4" padding="sm">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-success/10 border border-success/20 flex items-center justify-center">
                      <CheckCircle className="w-5 h-5 text-success" />
                    </div>
                    <div>
                      <p className="font-semibold text-sm">{selectedFile.name}</p>
                      <p className="text-xs text-text-secondary">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • Ready to analyze
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-3">
                    {!token && <Link href="/login" className="text-sm text-accent underline">Sign in to analyze your video</Link>}
                    <label className="flex items-start gap-2 text-xs text-text-secondary">
                      <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-0.5" />
                      I have permission to upload this clip and consent to server-side pose analysis and temporary result storage.
                    </label>
                    <div className="flex items-center gap-3">
                    <button
                      onClick={() => { setSelectedFile(null); setVideoUrl(null); setConsent(false); }}
                      className="px-4 py-2 bg-secondary text-text-primary text-sm font-semibold rounded-lg hover:bg-secondary/80 transition-colors"
                    >
                      Clear
                    </button>
                    <button 
                      onClick={triggerAnalysis}
                      disabled={!token || !consent}
                      className="disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 px-5 py-2 bg-accent text-accent-ink text-sm font-bold rounded-md hover:bg-accent-hover transition-colors duration-200"
                    >
                      <Activity className="w-4 h-4" />
                      Run Pose Analysis
                    </button>
                    </div>
                  </div>
                </GlassCard>
              </div>
            )}

            {errorMsg && (
              <div className="col-span-1 lg:col-span-3 mt-4">
                <div className="bg-danger/10 border border-danger/20 rounded-xl p-4 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-semibold text-danger text-sm">Upload Error</h4>
                    <p className="text-xs text-text-secondary mt-0.5">{errorMsg}</p>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

        {/* --- STATE 2: LOADING PROGRESS SCREEN --- */}
        {(status === 'uploading' || status === 'processing') && (
          <GlassCard className="max-w-2xl mx-auto flex flex-col items-center text-center my-12" padding="lg">
            <div className="relative w-20 h-20 mb-6">
              <div className="absolute inset-0 rounded-full border-4 border-accent/20 border-t-accent animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center">
                <Sparkles className="w-6 h-6 text-text-secondary" />
              </div>
            </div>

            <h3 className="text-xl font-bold mb-2">Analyzing Movement Technique</h3>
            <p className="text-text-secondary text-sm max-w-sm mb-6 leading-relaxed">
              {progressMsg}
            </p>

            {/* Progress Bar Container */}
            <div className="w-full bg-secondary rounded-full h-3 mb-2 overflow-hidden border border-border">
              <motion.div 
                className="bg-accent h-full"
                initial={{ width: '0%' }}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.5 }}
              />
            </div>
            <div className="flex justify-between w-full text-xs text-text-tertiary">
              <span>Progress: {progress}%</span>
              <span>Processing can take up to 3 minutes</span>
            </div>
          </GlassCard>
        )}

        {/* --- STATE 3: ERROR FAILURE --- */}
        {status === 'failed' && (
          <GlassCard className="max-w-lg mx-auto flex flex-col items-center text-center my-12" padding="lg">
            <div className="w-16 h-16 rounded-full bg-danger/10 border border-danger/20 flex items-center justify-center mb-4">
              <AlertTriangle className="w-8 h-8 text-danger" />
            </div>
            <h3 className="text-xl font-bold text-danger mb-2">Analysis Failed</h3>
            <p className="text-text-secondary text-sm mb-6 leading-relaxed">
              {errorMsg}
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <button type="button" onClick={useDeviceAnalysis} className="min-h-11 px-6 py-2.5 bg-accent text-accent-ink rounded-md font-bold">Use this video on my device</button>
              <button 
                onClick={resetAnalyzer}
                className="px-6 py-2.5 bg-secondary text-text-primary rounded-xl font-bold border border-border hover:bg-surface transition-colors"
              >
                Go Back
              </button>
              {selectedFile && serverAvailability==='available' && (
                <button 
                  onClick={triggerAnalysis}
                  className="px-6 py-2.5 bg-accent text-accent-ink rounded-md font-bold hover:bg-accent-hover transition-colors duration-200"
                >
                  Try Again
                </button>
              )}
            </div>
          </GlassCard>
        )}

        {/* --- STATE 4: COMPLETED PREMIUM DASHBOARD --- */}
        {status === 'completed' && result && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* LEFT COLUMN: Video Player & Scrubbing controls */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              <GlassCard className="relative overflow-hidden" padding="none">
                
                {/* Header panel */}
                <div className="flex justify-between items-center bg-surface/50 border-b border-border px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-success" />
                    <span className="font-bold text-sm">Frame Analyzer</span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-text-secondary">
                    <span>{result.width}x{result.height}</span>
                    <span>{result.fps} FPS</span>
                    <span>{result.duration}s</span>
                  </div>
                </div>

                {/* Video Window with Overlay Canvas */}
                <div className="relative bg-black aspect-video flex items-center justify-center">
                  <video
                    ref={videoRef}
                    src={videoUrl || undefined}
                    onTimeUpdate={handleTimeUpdate}
                    onLoadedMetadata={handleLoadedMetadata}
                    className="w-full h-full object-contain"
                  />
                  <VideoOverlay 
                    currentTime={currentTime}
                    frames={result.frames}
                    width={videoDimensions.width}
                    height={videoDimensions.height}
                    showSkeleton={showSkeleton}
                    showAngles={showAngles}
                  />
                </div>

                <FrameInspector frames={result.frames} currentTime={currentTime} />
                {/* Video controls */}
                <div className="p-4 border-t border-border bg-surface/30">
                  <div className="flex flex-col gap-3">
                    
                    {/* Time display & progress bar slider */}
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono w-10 text-left">
                        {currentTime.toFixed(2)}s
                      </span>
                      <input
                        type="range"
                        aria-label="Video timestamp in seconds"
                        min={0}
                        max={result.duration || 1}
                        step={0.01}
                        value={currentTime}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (videoRef.current) videoRef.current.currentTime = val;
                          setCurrentTime(val);
                        }}
                        className="flex-1 accent-accent h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
                      />
                      <span className="text-xs font-mono w-10 text-right">
                        {result.duration.toFixed(2)}s
                      </span>
                    </div>

                    {/* Button Controls Row */}
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => stepFrame('prev')}
                          title="Previous Frame"
                          className="p-2 bg-secondary text-text-primary rounded-lg hover:bg-border transition-colors border border-border"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          onClick={togglePlayback}
                          aria-label={isPlaying ? 'Pause video' : 'Play video'}
                          className="p-2 bg-accent text-accent-ink rounded-md hover:bg-accent-hover transition-colors"
                        >
                          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => stepFrame('next')}
                          title="Next Frame"
                          className="p-2 bg-secondary text-text-primary rounded-lg hover:bg-border transition-colors border border-border"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Display toggle checkboxes */}
                      <div className="flex items-center gap-4 text-xs font-semibold">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input 
                            type="checkbox" 
                            checked={showSkeleton} 
                            onChange={(e) => setShowSkeleton(e.target.checked)}
                            className="accent-accent" 
                          />
                          Skeleton
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input 
                            type="checkbox" 
                            checked={showAngles} 
                            onChange={(e) => setShowAngles(e.target.checked)}
                            className="accent-accent" 
                          />
                          Joint Angles
                        </label>
                      </div>

                      {/* Playback rate speed selector */}
                      <div className="flex items-center gap-1 bg-secondary rounded-lg p-1 border border-border text-xs">
                        {[0.25, 0.5, 1.0].map((rate) => (
                          <button
                            key={rate}
                            onClick={() => changeSpeed(rate)}
                            aria-pressed={playbackRate === rate}
                            className={`px-2 py-1 rounded font-bold transition-all ${
                              playbackRate === rate ? 'bg-background text-accent shadow-sm' : 'text-text-secondary hover:text-text-primary'
                            }`}
                          >
                            {rate}x
                          </button>
                        ))}
                      </div>

                    </div>
                  </div>
                </div>

              </GlassCard>

              {/* Statistics & Totals Panel */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <GlassCard className="flex flex-col items-center justify-center text-center p-4" padding="none">
                  <span className="text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Peak Velocity</span>
                  <span className="text-2xl font-black text-accent">{result.stats.peak_velocity} <span className="text-sm font-semibold">m/s</span></span>
                </GlassCard>
                <GlassCard className="flex flex-col items-center justify-center text-center p-4" padding="none">
                  <span className="text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Arm Strikes</span>
                  <span className="text-2xl font-mono font-medium tabular-nums text-text-primary">{result.stats.total_arm_strikes}</span>
                </GlassCard>
                <GlassCard className="flex flex-col items-center justify-center text-center p-4" padding="none">
                  <span className="text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Leg Strikes</span>
                  <span className="text-2xl font-black text-info">{result.stats.total_leg_strikes}</span>
                </GlassCard>
                <GlassCard className="flex flex-col items-center justify-center text-center p-4" padding="none">
                  <span className="text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Blocks</span>
                  <span className="text-2xl font-black text-success">{result.stats.total_blocks}</span>
                </GlassCard>
              </div>

              {/* Stance Timeline & Technique Timeline */}
              <GlassCard className="flex flex-col gap-4" padding="md">
                <h3 className="font-extrabold text-lg flex items-center gap-2">
                  <Clock className="w-5 h-5 text-accent" />
                  Technique Timeline
                </h3>
                
                {/* Horizontal tracks */}
                <div className="flex flex-col gap-4">
                  {/* Techniques Track */}
                  <div>
                    <div className="flex justify-between items-center text-xs text-text-secondary mb-1">
                      <span className="font-bold">Detected Techniques</span>
                      <span>Hover / Click blocks to scrub video</span>
                    </div>
                    <div className="h-6 bg-secondary rounded-lg relative overflow-hidden border border-border">
                      {result.technique_segments.map((seg: any) => {
                        const startPct = (seg.start_time / result.duration) * 100;
                        const widthPct = (seg.duration / result.duration) * 100;
                        return (
                          <button
                            key={seg.id}
                            type="button"
                            aria-label={`Seek to ${seg.name} at ${seg.start_time} seconds`}
                            onClick={() => jumpToTime(seg.start_time)}
                            className="absolute top-0 h-full bg-surface-hover border-x border-border-strong hover:bg-surface-elevated cursor-pointer flex items-center justify-center text-[10px] font-mono text-text-primary truncate px-1 transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2!"
                            style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                            title={`${seg.name} (${seg.start_time}s - ${seg.end_time}s)`}
                          >
                            {seg.name.split(' (')[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Stances Track */}
                  <div>
                    <div className="flex justify-between items-center text-xs text-text-secondary mb-1">
                      <span className="font-bold">Detected Stances</span>
                    </div>
                    <div className="h-6 bg-secondary rounded-lg relative overflow-hidden border border-border">
                      {result.stance_segments.map((seg: any) => {
                        const startPct = (seg.start_time / result.duration) * 100;
                        const widthPct = (seg.duration / result.duration) * 100;
                        return (
                          <button
                            key={seg.id}
                            type="button"
                            aria-label={`Seek to ${seg.name} at ${seg.start_time} seconds`}
                            onClick={() => jumpToTime(seg.start_time)}
                            className="absolute top-0 h-full bg-surface-hover border-x border-border-strong hover:bg-surface-elevated cursor-pointer flex items-center justify-center text-[10px] font-mono text-text-primary truncate px-1 transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2!"
                            style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                            title={`${seg.name} (${seg.start_time}s - ${seg.end_time}s)`}
                          >
                            {seg.name.split(' (')[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </GlassCard>

              {/* Line charts for Physics Metrics (Speed & Knee Angles) */}
              <GlassCard className="flex flex-col gap-4" padding="md">
                <h3 className="font-extrabold text-lg flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-accent" />
                  Movement proxies over time
                </h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Chart 1: Speed & Sway */}
                  <div className="bg-surface/30 p-2 border border-border rounded-xl">
                    <p className="text-xs font-bold text-text-secondary mb-2 text-center">Velocity (m/s) & Stability Sway</p>
                    <div className="h-48 text-xs">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={getLineData()}>
                          <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                          <XAxis dataKey="time" tickFormatter={(v) => `${v.toFixed(1)}s`} />
                          <YAxis />
                          <Tooltip labelFormatter={(l) => `Time: ${l.toFixed(2)}s`} />
                          <Legend />
                          <Line type="monotone" dataKey="Speed" stroke="var(--accent-primary)" strokeWidth={2} dot={false} name="Landmark Speed" />
                          <Line type="monotone" dataKey="Sway" stroke="var(--text-secondary)" strokeDasharray="4 3" strokeWidth={1.5} dot={false} name="Body-Center Sway" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Chart 2: Knee Angles */}
                  <div className="bg-surface/30 p-2 border border-border rounded-xl">
                    <p className="text-xs font-bold text-text-secondary mb-2 text-center">Knee Joint Angles (degrees)</p>
                    <div className="h-48 text-xs">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={getLineData()}>
                          <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                          <XAxis dataKey="time" tickFormatter={(v) => `${v.toFixed(1)}s`} />
                          <YAxis domain={[60, 180]} />
                          <Tooltip labelFormatter={(l) => `Time: ${l.toFixed(2)}s`} />
                          <Legend />
                          <Line type="monotone" dataKey="LKnee" stroke="var(--text-primary)" strokeWidth={1.5} dot={false} name="Left Knee" />
                          <Line type="monotone" dataKey="RKnee" stroke="var(--text-secondary)" strokeDasharray="4 3" strokeWidth={1.5} dot={false} name="Right Knee" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </GlassCard>

            </div>

            {/* RIGHT COLUMN: AI Coaching Report & Performance Radar */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              
              {/* Radar Scores Grid */}
              <GlassCard className="flex flex-col items-center justify-center" padding="md">
                <h3 className="font-extrabold text-lg self-start mb-1 flex items-center gap-2">
                  <Award className="w-5 h-5 text-accent" />
                  Performance Calibration
                </h3>
                <p className="text-text-secondary text-xs self-start mb-2">
                  Calculated from real pose landmark data.
                </p>

                {/* Score Formula Display */}
                <div className="w-full bg-surface/30 border border-border rounded-xl p-3 mb-4">
                  <p className="text-xs font-bold text-text-secondary mb-1">Score Formula:</p>
                  <p className="text-xs text-text-primary font-mono">{result.score_formula?.description}</p>
                  <div className="grid grid-cols-5 gap-2 mt-2 text-[10px]">
                    {Object.entries(result.score_formula?.weights || {}).map(([key, val]) => (
                      <div key={key} className="text-center p-1 bg-surface/50 rounded">
                        {key.charAt(0).toUpperCase() + key.slice(1)}: {(val as number) * 100}%
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recharts Radar Chart */}
                <div className="w-full h-64 flex items-center justify-center text-xs">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart cx="50%" cy="50%" outerRadius="70%" data={[
                      { subject: 'Stability', A: result.scores.stability },
                      { subject: 'Guard', A: result.scores.guard },
                      { subject: 'Velocity', A: result.scores.velocity },
                      { subject: 'Precision', A: result.scores.precision },
                      { subject: 'Symmetry', A: result.scores.symmetry }
                    ]}>
                      <PolarGrid stroke="var(--border)" />
                      <PolarAngleAxis dataKey="subject" stroke="var(--text-secondary)" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} />
                      <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: 'var(--text-tertiary)' }} />
                      <Radar name="Performance" dataKey="A" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.2} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>

                {/* Score Indicators Grid */}
                <div className="grid grid-cols-5 w-full gap-2 border-t border-border pt-4">
                  <div className="text-center p-2 bg-surface/50 rounded-xl">
                    <p className="text-[10px] font-bold text-text-secondary uppercase">Overall</p>
                    <p className="text-lg font-black text-accent">{result.scores.overall}/100</p>
                  </div>
                  <div className="text-center p-2 bg-surface/50 rounded-xl">
                    <p className="text-[10px] font-bold text-text-secondary uppercase">Stability</p>
                    <p className="text-lg font-mono font-medium tabular-nums text-text-primary">{result.scores.stability}/100</p>
                  </div>
                  <div className="text-center p-2 bg-surface/50 rounded-xl">
                    <p className="text-[10px] font-bold text-text-secondary uppercase">Guard</p>
                    <p className="text-lg font-black text-info">{result.scores.guard == null ? 'Not measured' : `${result.scores.guard}/100`}</p>
                  </div>
                  <div className="text-center p-2 bg-surface/50 rounded-xl">
                    <p className="text-[10px] font-bold text-text-secondary uppercase">Precision</p>
                    <p className="text-lg font-black text-success">{result.scores.precision == null ? 'Not measured' : `${result.scores.precision}/100`}</p>
                  </div>
                  <div className="text-center p-2 bg-surface/50 rounded-xl">
                    <p className="text-[10px] font-bold text-text-secondary uppercase">Symmetry</p>
                    <p className="text-lg font-black text-yellow-500">{result.scores.symmetry}/100</p>
                  </div>
                </div>
              </GlassCard>

              {/* Limitations Section */}
              <GlassCard className="flex flex-col gap-3" padding="md">
                <h3 className="font-bold text-sm flex items-center gap-2 text-text-secondary">
                  <AlertTriangle className="w-4 h-4" />
                  Important Limitations
                </h3>
                <ul className="text-xs text-text-secondary space-y-1">
                  <li>• This app uses 2D monocular pose estimation (MediaPipe), not true 3D tracking</li>
                  <li>• Depth estimation is approximate and should not be used for precise measurements</li>
                  <li>• Technique classification is limited to broad categories (Arm Strike, Leg Strike, Block)</li>
                  <li>• Kata sequence recognition is unavailable; no trained classifier is included</li>
                  <li>• Scores are based on pose landmarks only and do not measure physical force or power</li>
                </ul>
              </GlassCard>

              {/* AI Coaching Report Section */}
              <GlassCard className="flex flex-col gap-6" padding="md">
                
                {/* Header info */}
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Sparkles className="w-5 h-5 text-accent animate-pulse" />
                    <h3 className="font-extrabold text-xl">Pose Feedback</h3>
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    Feedback from experimental pose heuristics. No external AI provider is used.
                  </p>
                </div>

                {/* Recognized Kata banner */}
                <div className="flex items-center justify-between p-3.5 bg-accent/10 border border-accent/20 rounded-xl">
                  <div>
                    <p className="text-xs text-text-secondary font-semibold">Identified Sequence</p>
                    <p className="font-black text-base text-accent">{result.kata_recognition.name}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-text-secondary font-semibold">Confidence</p>
                    <p className="font-mono font-medium tabular-nums text-base text-text-primary">{(result.kata_recognition.confidence * 100).toFixed(0)}%</p>
                  </div>
                </div>

                {/* Overall Paragraph */}
                <div className="bg-surface/30 p-4 border border-border rounded-2xl text-sm leading-relaxed text-text-secondary">
                  {result.ai_report.overall_feedback}
                </div>

                {/* Strengths List */}
                <div>
                  <h4 className="font-bold text-sm text-success flex items-center gap-2 mb-2">
                    <CheckCircle className="w-4.5 h-4.5 shrink-0" />
                    Strengths Observed
                  </h4>
                  <ul className="space-y-1.5 pl-1.5 text-xs text-text-secondary">
                    {result.ai_report.strengths.map((str: string, index: number) => (
                      <li key={index} className="flex items-start gap-1.5">
                        <span className="text-success shrink-0 mt-0.5">•</span>
                        <span>{str}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Improvements List */}
                <div>
                  <h4 className="font-bold text-sm text-danger flex items-center gap-2 mb-2">
                    <ShieldAlert className="w-4.5 h-4.5 shrink-0" />
                    Technical Improvements
                  </h4>
                  <ul className="space-y-1.5 pl-1.5 text-xs text-text-secondary">
                    {result.ai_report.improvements.map((imp: string, index: number) => (
                      <li key={index} className="flex items-start gap-1.5">
                        <span className="text-danger shrink-0 mt-0.5">•</span>
                        <span>{imp}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Actionable recommendations */}
                <div className="border-t border-border pt-4">
                  <h4 className="font-bold text-sm text-accent flex items-center gap-2 mb-3">
                    <Zap className="w-4.5 h-4.5 shrink-0" />
                    Actionable Drills & Tips
                  </h4>
                  <div className="flex flex-col gap-2.5">
                    {result.ai_report.recommendations.map((rec: string, index: number) => (
                      <div key={index} className="bg-surface/50 border border-border p-3 rounded-xl flex items-start gap-2.5">
                        <div className="w-5 h-5 rounded-md bg-accent/10 border border-accent/20 flex items-center justify-center text-[10px] font-black text-accent shrink-0 mt-0.5">
                          {index + 1}
                        </div>
                        <p className="text-xs text-text-secondary leading-relaxed">{rec}</p>
                      </div>
                    ))}
                  </div>
                </div>

              </GlassCard>

            </div>

          </div>
        )}

        </div>
      </main>

      <Footer />

      {/* Webcam modal */}
      {showWebcam && (
        <WebcamRecorder 
          onRecordComplete={handleWebcamComplete} 
          onClose={() => setShowWebcam(false)} 
        />
      )}
    </div>
  );
}
