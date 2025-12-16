import React, { useState, useRef, useEffect } from 'react';
import { Scene, SceneCount, GenerationStatus, Quality, AspectRatio } from './types';
import { planStoryScenes, generateSceneImage, generateSpeech } from './services/geminiService';
import { BATCH_SIZE, BATCH_DELAY_MS } from './constants';
import { Button } from './components/Button';
import { ImageCard } from './components/ImageCard';
import { GenerationOverlay } from './components/GenerationOverlay';
import { Toast } from './components/Toast';

const EXAMPLE_PROMPTS = [
  { 
    label: "STORY", 
    text: "A gritty noir detective story set in 1940s Chicago, following a PI as he unravels a conspiracy involving a missing heiress." 
  },
  { 
    label: "REEL", 
    text: "A high-energy, fast-paced cyberpunk chase scene designed for a 15-second social media reel. Neon lights, fast cars, and glitch effects." 
  },
  { 
    label: "EDUCATIONAL", 
    text: "A visual derivation of Euler's Identity, e^(iπ) + 1 = 0, visualizing the complex number plane, the unit circle, and the Taylor series expansions converging." 
  },
  { 
    label: "NEWS", 
    text: "Breaking News coverage of a massive alien spacecraft landing in Times Square, capturing crowd reactions and military response." 
  },
  { 
    label: "TECHNOLOGICAL", 
    text: "A deep dive into the internal components of a quantum computer, visualizing the cooling systems and qubits in a futuristic lab." 
  }
];

const ASPECT_RATIOS: { value: AspectRatio; label: string; icon: string }[] = [
  { value: '16:9', label: 'Landscape', icon: '▭' },
  { value: '9:16', label: 'Portrait', icon: '▯' },
  { value: '4:3', label: 'Classic', icon: '□' },
  { value: '1:1', label: 'Square', icon: '■' },
  { value: '21:9', label: 'Cinema', icon: '▬' },
];

// Helper to load images for canvas drawing
const loadImage = (src: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
};

const App: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState<SceneCount>(10);
  const [quality, setQuality] = useState<Quality>('standard');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [status, setStatus] = useState<GenerationStatus>(GenerationStatus.IDLE);
  const [error, setError] = useState<string | null>(null);
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  
  // Store the AI-determined style
  const [generatedStyle, setGeneratedStyle] = useState<string>('');

  // Video/Audio generation state
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [videoExt, setVideoExt] = useState<string>('webm');
  const [isForging, setIsForging] = useState(false);

  // Background Music State
  const [bgMusicFile, setBgMusicFile] = useState<File | null>(null);
  const [bgMusicVolume, setBgMusicVolume] = useState<number>(0.25);

  // Progress tracking for overlay
  const [progressCount, setProgressCount] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);

  // Toast notification state
  const [toast, setToast] = useState<{message: string, type: 'info' | 'success' | 'error'} | null>(null);

  const abortControllerRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    // Initialize AudioContext with system default settings for maximum compatibility
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    audioContextRef.current = new AudioContextClass();
    return () => {
      audioContextRef.current?.close();
    };
  }, []);

  const showToast = (message: string, type: 'info' | 'success' | 'error' = 'info') => {
    setToast({ message, type });
  };

  // Updated: Manual PCM Decoding for Gemini 2.5 Flash TTS
  const decodePCM = (base64: string): AudioBuffer => {
    if (!audioContextRef.current) throw new Error("AudioContext not initialized");
    
    // Decode base64 to binary string
    const binaryString = atob(base64);
    const len = binaryString.length;
    
    // Convert to Uint8Array
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    
    // Convert Uint8Array to Int16Array (PCM data is 16-bit little endian)
    const int16Data = new Int16Array(bytes.buffer);
    
    const sampleRate = 24000; // Gemini TTS standard output
    const numChannels = 1;    // Mono
    
    // Create AudioBuffer
    // Note: We use the sampleRate of the source audio (24k), not the context.
    const buffer = audioContextRef.current.createBuffer(numChannels, int16Data.length, sampleRate);
    const channelData = buffer.getChannelData(0);
    
    // Convert Int16 to Float32 [-1.0, 1.0]
    for (let i = 0; i < int16Data.length; i++) {
      channelData[i] = int16Data[i] / 32768.0;
    }
    
    return buffer;
  };

  const handleStart = async () => {
    if (!prompt.trim()) return;
    
    setError(null);
    setScenes([]);
    setVideoUrl(null);
    setAudioUrl(null);
    setGeneratedStyle('');
    setStatus(GenerationStatus.PLANNING);
    setProgressCount(0);
    setProgressTotal(0);
    abortControllerRef.current = false;

    // Ensure Audio Context is ready (user interaction required for some browsers, but we're inside a click handler)
    if (audioContextRef.current?.state === 'suspended') {
      await audioContextRef.current.resume();
    }

    try {
      // --- Step 1: Director Mode (Planning) ---
      // Now returns { visual_style, scenes }
      const plan = await planStoryScenes(prompt, count, referenceImage || undefined);
      
      setGeneratedStyle(plan.visual_style);
      showToast(`Style Detected: ${plan.visual_style}`, "info");

      const newScenes: Scene[] = plan.scenes.map((scene, index) => ({
        id: index,
        description: scene.visual_description,
        narration: scene.narration_script,
        status: 'pending'
      }));

      setScenes(newScenes);

      // --- Step 2: Image Generation ---
      setStatus(GenerationStatus.GENERATING);
      const totalTasks = newScenes.length * 2; // Images + Audio
      setProgressTotal(totalTasks);
      setProgressCount(0);
      
      const generatedScenes = await processBatches(newScenes, prompt, plan.visual_style, newScenes.map(s => s.id), 0);
      
      if (abortControllerRef.current) return;

      // --- Step 3: Audio Generation ---
      setStatus(GenerationStatus.NARRATING);
      
      const scenesToNarrate = generatedScenes;
      let completedAudio = 0;
      const baseProgress = newScenes.length; // Images are done

      // Sync progress
      setProgressCount(baseProgress);

      const AUDIO_BATCH_SIZE = 5; // Batch size set to 5 as requested
      let audioScenes = [...scenesToNarrate];

      for (let i = 0; i < audioScenes.length; i += AUDIO_BATCH_SIZE) {
         if (abortControllerRef.current) break;
         const batch = audioScenes.slice(i, i + AUDIO_BATCH_SIZE);
         
         const batchPromises = batch.map(async (scene) => {
             if (!scene.narration) {
               return { ...scene, duration: 3 }; // Default if no narration
             }
             try {
                 const audioBase64 = await generateSpeech(scene.narration);
                 // Synchronous PCM decoding
                 const audioBuffer = decodePCM(audioBase64);
                 return { ...scene, audioBase64, duration: audioBuffer.duration };
             } catch (e) {
                 console.error(`Audio gen failed for scene ${scene.id}`, e);
                 // Fallback: 3 seconds
                 return { ...scene, duration: 3 }; 
             }
         });

         const updatedBatch = await Promise.all(batchPromises);
         
         setScenes(prev => {
             const next = [...prev];
             updatedBatch.forEach(u => {
                 const idx = next.findIndex(n => n.id === u.id);
                 if (idx !== -1) next[idx] = u;
             });
             return next;
         });
         
         updatedBatch.forEach(u => {
            const idx = audioScenes.findIndex(a => a.id === u.id);
            if (idx !== -1) audioScenes[idx] = u;
         });

         completedAudio += batch.length;
         setProgressCount(baseProgress + completedAudio);
         
         // Delay between batches to allow for some quota recovery if needed, although retry logic handles it
         await new Promise(r => setTimeout(r, 500));
      }

      setStatus(GenerationStatus.COMPLETED);

    } catch (e: any) {
      console.error(e);
      setError(e.message || "An unexpected error occurred.");
      setStatus(GenerationStatus.IDLE);
    }
  };

  /**
   * Generalized batch processor for Images
   */
  const processBatches = async (
    currentScenes: Scene[], 
    contextPrompt: string, 
    style: string,
    targetIds: number[],
    baseProgress: number
  ): Promise<Scene[]> => {
    let localScenes = [...currentScenes];
    let completedInBatch = 0;
    
    for (let i = 0; i < targetIds.length; i += BATCH_SIZE) {
      if (abortControllerRef.current) break;

      const batchIds = targetIds.slice(i, i + BATCH_SIZE);
      
      setScenes(prev => {
        const next = prev.map(s => 
          batchIds.includes(s.id) ? { ...s, status: 'generating' as const } : s
        );
        localScenes = next; 
        return next;
      });

      const promises = batchIds.map(async (id) => {
        const scene = localScenes.find(s => s.id === id);
        if (!scene) return;

        try {
          const promptToUse = scene.generationPrompt || scene.description;
          const base64Image = await generateSceneImage(
            promptToUse, 
            contextPrompt,
            style, // Pass the AI-detected style
            quality,
            aspectRatio
          );
          
          const updatedScene = { ...scene, status: 'completed' as const, imageUrl: base64Image };
          const idx = localScenes.findIndex(s => s.id === id);
          if (idx !== -1) localScenes[idx] = updatedScene;
          
          setScenes(prev => prev.map(s => s.id === id ? updatedScene : s));

        } catch (err: any) {
          const isRateLimit = err.message === 'RATE_LIMIT';
          const errorScene = { 
            ...scene, 
            status: 'error' as const, 
            errorMessage: isRateLimit ? 'Rate Limit Hit' : 'Generation Failed' 
          };
          const idx = localScenes.findIndex(s => s.id === id);
          if (idx !== -1) localScenes[idx] = errorScene;

          setScenes(prev => prev.map(s => s.id === id ? errorScene : s));
        }
      });

      await Promise.all(promises);
      
      completedInBatch += batchIds.length;
      setProgressCount(baseProgress + completedInBatch);

      if (i + BATCH_SIZE < targetIds.length) {
        await new Promise(resolve => setTimeout(resolve, BATCH_DELAY_MS));
      }
    }
    
    return localScenes;
  };

  const forgeVideo = async () => {
    const validScenes = scenes.filter(s => s.status === 'completed' && s.imageUrl);
    if (validScenes.length === 0) return;

    setIsForging(true);
    setVideoUrl(null);
    setAudioUrl(null);

    try {
      if (!audioContextRef.current) throw new Error("No Audio Context");
      if (audioContextRef.current.state === 'suspended') await audioContextRef.current.resume();

      const actx = audioContextRef.current;

      // 1. Prepare Assets
      const assets = await Promise.all(validScenes.map(async (scene) => {
        const img = await loadImage(scene.imageUrl!);
        let buffer: AudioBuffer | null = null;
        if (scene.audioBase64) {
          try {
            buffer = decodePCM(scene.audioBase64);
          } catch(e) {
            console.warn("Failed to decode audio for scene", scene.id, e);
          }
        }
        const duration = scene.duration || buffer?.duration || 3; 
        return { img, buffer, duration };
      }));

      // 2. Prepare Background Music
      let bgBuffer: AudioBuffer | null = null;
      if (bgMusicFile) {
        try {
            const arrayBuffer = await bgMusicFile.arrayBuffer();
            // Decode the file data
            bgBuffer = await actx.decodeAudioData(arrayBuffer);
        } catch (e) {
            console.error("Failed to decode background music", e);
            showToast("Failed to load music track", "error");
        }
      }

      // 3. Setup Canvas
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error("Canvas not supported");

      const firstImg = assets[0].img;
      canvas.width = firstImg.naturalWidth || 640;
      canvas.height = firstImg.naturalHeight || 360;

      // 4. Setup Audio Destination & Combined Stream
      const audioDest = actx.createMediaStreamDestination();
      const videoStream = canvas.captureStream(30);
      
      const combinedTracks = [
        ...videoStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks()
      ];
      const combinedStream = new MediaStream(combinedTracks);

      // Codec selection (WebM priority for Chrome/Win, MP4 for Safari)
      const mimeTypes = [
        'video/webm;codecs=vp9,opus',      
        'video/webm;codecs=vp8,opus',      
        'video/webm',                      
        'video/mp4;codecs=avc1,mp4a.40.2', 
        'video/mp4'                        
      ];
      
      let mimeType = mimeTypes.find(type => MediaRecorder.isTypeSupported(type)) || '';
      const isChrome = navigator.userAgent.includes("Chrome");
      if (isChrome && mimeType.includes("mp4") && MediaRecorder.isTypeSupported('video/webm')) {
          mimeType = 'video/webm;codecs=vp9,opus';
      }

      const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
      setVideoExt(extension);

      const recorder = new MediaRecorder(combinedStream, {
        mimeType: mimeType || undefined,
        videoBitsPerSecond: 25000000 
      });

      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        setVideoUrl(url);
        setIsForging(false);
      };

      recorder.start();

      // 5. Start Background Music (Recording)
      let bgSource: AudioBufferSourceNode | null = null;
      if (bgBuffer) {
        bgSource = actx.createBufferSource();
        bgSource.buffer = bgBuffer;
        bgSource.loop = true;
        const bgGain = actx.createGain();
        bgGain.gain.value = bgMusicVolume;
        bgSource.connect(bgGain);
        bgGain.connect(audioDest);
        bgSource.start();
      }

      // 6. Create separate consolidated audio file (WAV) + Mix BG Music
      const WAV_SAMPLE_RATE = 24000;
      const totalDuration = assets.reduce((acc, cur) => acc + cur.duration, 0);
      const totalSamples = Math.ceil(totalDuration * WAV_SAMPLE_RATE);
      
      const fullAudioBuffer = actx.createBuffer(1, Math.max(1, totalSamples), WAV_SAMPLE_RATE);
      const channelData = fullAudioBuffer.getChannelData(0);
      
      // -- Mix Speech --
      let offset = 0;
      for (const asset of assets) {
        if (asset.buffer) {
          const assetData = asset.buffer.getChannelData(0);
          for (let i = 0; i < assetData.length; i++) {
            if (offset + i < channelData.length) {
              channelData[offset + i] = assetData[i];
            }
          }
        }
        offset += Math.floor(asset.duration * WAV_SAMPLE_RATE);
      }

      // -- Mix Background Music (Manual Buffer Mixing) --
      if (bgBuffer) {
        const bgData = bgBuffer.getChannelData(0);
        // Note: bgBuffer might have a different sample rate than WAV_SAMPLE_RATE (24k).
        // Ideally we resample, but for simplicity we'll assume linear playback or skip resampling logic in this raw loop
        // If sample rates mismatch significantly, pitch might change in the WAV download vs the video. 
        // To fix properly for WAV, we should rely on the AudioContext recording if we want perfect mix, 
        // but `audioDest` gives us a stream, not a buffer.
        // Simple Resampling Hack: nearest neighbor if we assume standard 44.1/48k bg music -> 24k output
        const ratio = bgBuffer.sampleRate / WAV_SAMPLE_RATE;
        
        for (let i = 0; i < channelData.length; i++) {
             // Calculate position in source buffer
             const srcIdx = Math.floor((i * ratio)) % bgData.length;
             // Add to existing speech (mix)
             const sample = bgData[srcIdx] * bgMusicVolume;
             channelData[i] = Math.max(-1, Math.min(1, channelData[i] + sample)); // Simple limiting
        }
      }
      
      const wavBlob = bufferToWav(fullAudioBuffer);
      setAudioUrl(URL.createObjectURL(wavBlob));

      // 7. Playback & Record Loop
      for (const asset of assets) {
        ctx.fillStyle = 'black';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(asset.img, 0, 0, canvas.width, canvas.height);

        if (asset.buffer) {
            const source = actx.createBufferSource();
            source.buffer = asset.buffer;
            source.connect(audioDest);
            source.start();
        }

        await new Promise(r => setTimeout(r, asset.duration * 1000));
      }

      await new Promise(r => setTimeout(r, 500));
      
      if (bgSource) {
          bgSource.stop();
      }
      
      recorder.stop();

    } catch (e) {
      console.error(e);
      alert("Video Forge Failed. Browser might restrict autoplay audio.");
      setIsForging(false);
    }
  };

  function bufferToWav(abuffer: AudioBuffer) {
    const numOfChan = abuffer.numberOfChannels;
    const length = abuffer.length * numOfChan * 2 + 44;
    const buffer = new ArrayBuffer(length);
    const view = new DataView(buffer);
    const channels = [];
    let i;
    let sample;
    let offset = 0;
    let pos = 0;

    setUint32(0x46464952); 
    setUint32(length - 8); 
    setUint32(0x45564157); 

    setUint32(0x20746d66); 
    setUint32(16); 
    setUint16(1); 
    setUint16(numOfChan);
    setUint32(abuffer.sampleRate);
    setUint32(abuffer.sampleRate * 2 * numOfChan); 
    setUint16(numOfChan * 2); 
    setUint16(16); 

    setUint32(0x61746164); 
    setUint32(length - pos - 4); 

    for (i = 0; i < abuffer.numberOfChannels; i++)
      channels.push(abuffer.getChannelData(i));

    while (pos < length) {
      for (i = 0; i < numOfChan; i++) {
        sample = Math.max(-1, Math.min(1, channels[i][offset] || 0)); 
        sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0; 
        view.setInt16(pos, sample, true); 
        pos += 2;
      }
      offset++; 
    }

    return new Blob([buffer], { type: "audio/wav" });

    function setUint16(data: any) {
      view.setUint16(pos, data, true);
      pos += 2;
    }
    function setUint32(data: any) {
      view.setUint32(pos, data, true);
      pos += 4;
    }
  }

  const retryScene = async (id: number) => {
    const scene = scenes.find(s => s.id === id);
    if (!scene) return;

    setScenes(prev => prev.map(s => s.id === id ? { ...s, status: 'generating' } : s));

    try {
      const promptToUse = scene.generationPrompt || scene.description;
      const base64Image = await generateSceneImage(promptToUse, prompt, generatedStyle, quality, aspectRatio);
      setScenes(prev => prev.map(s => 
        s.id === id ? { ...s, status: 'completed', imageUrl: base64Image } : s
      ));
    } catch (err) {
      setScenes(prev => prev.map(s => 
        s.id === id ? { ...s, status: 'error', errorMessage: 'Retry Failed' } : s
      ));
    }
  };

  const handleAbort = () => {
    abortControllerRef.current = true;
    setStatus(GenerationStatus.IDLE);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      setReferenceImage(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleMusicUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
          setBgMusicFile(file);
      }
  };

  const handleDownload = (url: string, filename: string) => {
    showToast("Download Started...", "info");
    
    // Slight delay to ensure the toast renders before the main thread gets busy with the download event (though minimal for blob)
    setTimeout(() => {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        
        // Simulate completion feedback since blob downloads are effectively instant
        setTimeout(() => {
            showToast("Download Complete", "success");
        }, 1500);
    }, 100);
  };

  const isOverlayVisible = [
    GenerationStatus.PLANNING,
    GenerationStatus.GENERATING,
    GenerationStatus.NARRATING,
  ].includes(status);

  return (
    <div className="min-h-screen bg-black text-white font-mono selection:bg-white selection:text-black">
      
      {/* Toast Notification */}
      {toast && (
        <Toast 
          message={toast.message} 
          type={toast.type} 
          onClose={() => setToast(null)} 
        />
      )}

      {/* Overlay for Process */}
      <GenerationOverlay 
        isVisible={isOverlayVisible}
        status={status}
        completed={progressCount}
        total={progressTotal}
        onAbort={handleAbort}
      />

      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-40 bg-black/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 bg-white rotate-45"></div>
            <h1 className="text-2xl font-bold tracking-[0.2em] uppercase">Obsidian Forge</h1>
          </div>
          <div className="flex gap-4 items-center">
             <button 
               onClick={() => {
                 setPrompt('');
                 setScenes([]);
                 setReferenceImage(null);
                 setVideoUrl(null);
                 setAudioUrl(null);
                 setBgMusicFile(null);
                 setStatus(GenerationStatus.IDLE);
               }}
               className="text-xs uppercase hover:text-white/70"
             >
               Reset
             </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="pt-32 pb-20 px-6 max-w-7xl mx-auto">
        
        {/* Input Section */}
        <section className={`mb-16 transition-all duration-500 ${status !== GenerationStatus.IDLE && status !== GenerationStatus.COMPLETED ? 'opacity-0 pointer-events-none' : ''}`}>
          <div className="max-w-4xl mx-auto space-y-8">
            
            <div className="grid grid-cols-1 md:grid-cols-[1fr,300px] gap-8">
              {/* Text Input */}
              <div className="space-y-2">
                <label className="block text-xs uppercase tracking-widest text-white/60">Forge Your Video</label>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe your video idea... (e.g., 'A nature documentary about glowing mushrooms')"
                  className="w-full bg-neutral-950 border border-white/20 p-6 text-lg focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all min-h-[200px] resize-none placeholder:text-white/20"
                />
              </div>

              {/* Controls Column */}
              <div className="space-y-6">
                
                {/* Reference Image */}
                <div className="space-y-2">
                   <label className="block text-xs uppercase tracking-widest text-white/60">Reference Asset</label>
                   <div 
                     onClick={() => fileInputRef.current?.click()}
                     className="w-full h-24 border border-dashed border-white/20 hover:border-white hover:bg-white/5 cursor-pointer flex flex-col items-center justify-center transition-all overflow-hidden relative"
                   >
                     {referenceImage ? (
                       <img src={referenceImage} alt="Reference" className="w-full h-full object-cover opacity-50" />
                     ) : (
                       <div className="text-center p-2">
                         <span className="text-xl mb-1 block">+</span>
                         <span className="text-[10px] uppercase">Upload Image</span>
                       </div>
                     )}
                     <input 
                       ref={fileInputRef}
                       type="file" 
                       accept="image/*"
                       className="hidden" 
                       onChange={handleFileChange}
                     />
                   </div>
                </div>

                {/* Soundtrack Selection */}
                <div className="space-y-2">
                    <label className="block text-xs uppercase tracking-widest text-white/60">Soundtrack</label>
                    <div className="bg-neutral-900 border border-white/20 p-3 space-y-3">
                        <div 
                            onClick={() => musicInputRef.current?.click()}
                            className="cursor-pointer flex items-center gap-3 hover:text-forge transition-colors"
                        >
                            <div className="w-8 h-8 border border-white/20 flex items-center justify-center text-xs">
                                ♫
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="text-xs truncate">
                                    {bgMusicFile ? bgMusicFile.name : "Select Audio Track..."}
                                </div>
                                <div className="text-[10px] text-white/40 uppercase">
                                    {bgMusicFile ? "Custom Track Loaded" : "No Track Selected"}
                                </div>
                            </div>
                            {bgMusicFile && (
                                <button 
                                    onClick={(e) => { e.stopPropagation(); setBgMusicFile(null); }}
                                    className="text-xs hover:text-red-500 p-1"
                                >
                                    ✕
                                </button>
                            )}
                        </div>
                        <input 
                            ref={musicInputRef}
                            type="file" 
                            accept="audio/*"
                            className="hidden" 
                            onChange={handleMusicUpload}
                        />
                        
                        {/* Volume Control */}
                        <div className="space-y-1 pt-2 border-t border-white/10">
                            <div className="flex justify-between text-[10px] uppercase text-white/60">
                                <span>Mix Volume</span>
                                <span>{Math.round(bgMusicVolume * 100)}%</span>
                            </div>
                            <input 
                                type="range" 
                                min="0" 
                                max="1" 
                                step="0.05"
                                value={bgMusicVolume}
                                onChange={(e) => setBgMusicVolume(parseFloat(e.target.value))}
                                className="w-full h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-white"
                            />
                        </div>
                    </div>
                </div>

                {/* Aspect Ratio Selector */}
                <div className="space-y-2">
                  <label className="block text-xs uppercase tracking-widest text-white/60">Aspect Ratio</label>
                  <div className="grid grid-cols-5 gap-2">
                    {ASPECT_RATIOS.map((ratio) => (
                      <button
                        key={ratio.value}
                        onClick={() => setAspectRatio(ratio.value)}
                        className={`py-2 text-xs border flex flex-col items-center gap-1 transition-all ${
                          aspectRatio === ratio.value 
                            ? 'bg-white text-black border-white' 
                            : 'border-white/20 text-white/60 hover:border-white/40'
                        }`}
                        title={ratio.label}
                      >
                        <span className="text-sm leading-none">{ratio.icon}</span>
                        <span className="text-[9px] uppercase scale-90">{ratio.value}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quality Selector */}
                 <div className="space-y-2">
                  <label className="block text-xs uppercase tracking-widest text-white/60">Quality</label>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => setQuality('standard')}
                      className={`flex-1 py-2 text-xs border ${quality === 'standard' ? 'bg-white text-black border-white' : 'border-white/20 text-white/60'}`}
                    >
                      Standard
                    </button>
                    <button 
                      onClick={() => setQuality('high')}
                      className={`flex-1 py-2 text-xs border ${quality === 'high' ? 'bg-white text-black border-white' : 'border-white/20 text-white/60'}`}
                    >
                      High
                    </button>
                  </div>
                </div>

              </div>
            </div>

            {/* Quick Prompts */}
            <div className="space-y-2">
              <label className="block text-xs uppercase tracking-widest text-white/60">Quick Forges</label>
              <div className="flex flex-wrap gap-2">
                {EXAMPLE_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    onClick={() => setPrompt(item.text)}
                    className="text-[10px] font-mono uppercase tracking-wider border border-white/10 px-3 py-1.5 hover:bg-white hover:text-black transition-all"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-col md:flex-row gap-8 items-end justify-between pt-4 border-t border-white/10">
              <div className="space-y-2 w-full md:w-auto">
                <label className="block text-xs uppercase tracking-widest text-white/60">Frame Count</label>
                <div className="flex gap-2">
                  {([10, 20, 30] as SceneCount[]).map((c) => (
                    <button
                      key={c}
                      onClick={() => setCount(c)}
                      className={`px-4 py-2 text-sm border border-white/20 font-bold transition-all hover:bg-white/10
                        ${count === c ? 'bg-white text-black border-white' : 'text-white'}`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <Button 
                onClick={handleStart} 
                disabled={!prompt.trim()}
                className="w-full md:w-auto min-w-[240px]"
              >
                Initiate Video Forge
              </Button>
            </div>

            {error && (
              <div className="p-4 border border-red-500 text-red-500 bg-red-950/20 text-sm">
                SYSTEM ERROR: {error}
              </div>
            )}
          </div>
        </section>

        {/* Timeline Grid & Video Controls */}
        {scenes.length > 0 && (
          <section className="space-y-8 animate-in fade-in slide-in-from-bottom-10 duration-700">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 flex-grow">
                <div className="h-px bg-white/20 flex-grow"></div>
                <h2 className="text-xl tracking-widest uppercase">Video Sequence</h2>
                <div className="h-px bg-white/20 flex-grow"></div>
              </div>

               {/* Video Generation Button */}
               {scenes.some(s => s.status === 'completed') && (
                  <div className="flex-shrink-0 pl-4">
                     <Button 
                       onClick={forgeVideo} 
                       disabled={isForging}
                       isLoading={isForging}
                       variant="secondary"
                       className="text-xs py-2 px-4 h-full"
                     >
                       {isForging ? 'Syncing Audio & Video...' : 'Compile Final Cut'}
                     </Button>
                  </div>
              )}
            </div>

            {/* Video Player & Download */}
            {(videoUrl || audioUrl) && (
                <div className="w-full max-w-3xl mx-auto bg-neutral-900 border border-white/20 p-6 animate-in fade-in duration-500 space-y-4">
                     <div className="flex justify-between items-center">
                         <span className="text-xs uppercase tracking-widest text-white/60">Final Output</span>
                         <div className="flex gap-2">
                           {audioUrl && (
                             <button
                               onClick={() => handleDownload(audioUrl, `obsidian-forge-audio.wav`)}
                               className="text-[10px] uppercase text-white/60 hover:text-white transition-colors flex items-center gap-2 border border-white/20 hover:border-white px-3 py-1"
                             >
                                <span>Download Audio Only</span>
                             </button>
                           )}
                           {videoUrl && (
                             <button
                               onClick={() => handleDownload(videoUrl, `obsidian-forge-${aspectRatio.replace(':','-')}.${videoExt}`)}
                               className="text-[10px] uppercase text-forge font-bold hover:text-white transition-colors flex items-center gap-2 border border-forge/20 hover:border-white px-3 py-1 rounded-sm hover:bg-white/10"
                             >
                                <span>Download Video ({videoExt.toUpperCase()})</span>
                             </button>
                           )}
                         </div>
                     </div>
                     {videoUrl && (
                       <video controls src={videoUrl} className="w-full aspect-square md:aspect-video bg-black object-contain border border-white/10" />
                     )}
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
              {scenes.map((scene) => (
                <ImageCard key={scene.id} scene={scene} onRetry={retryScene} />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};

export default App;