import { GoogleGenAI, Modality, LiveServerMessage } from "@google/genai";

export class LiveAssistantSession {
  private ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  private session: any = null;
  private audioContext: AudioContext | null = null;
  private audioWorklet: AudioWorkletNode | null = null;
  private microphoneStream: MediaStream | null = null;
  private onMessageCallback: (text: string) => void;
  private onStatusChange: (status: 'idle' | 'connecting' | 'active') => void;

  constructor(
    onMessage: (text: string) => void,
    onStatusChange: (status: 'idle' | 'connecting' | 'active') => void
  ) {
    this.onMessageCallback = onMessage;
    this.onStatusChange = onStatusChange;
  }

  async start() {
    this.onStatusChange('connecting');
    try {
      this.audioContext = new AudioContext({ sampleRate: 16000 });
      
      // We need to load a simple worklet for audio processing
      // For simplicity in this environment, we'll use a ScriptProcessor if worklets are tricky,
      // but the guidelines suggest manual PCM.
      
      this.microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = this.audioContext.createMediaStreamSource(this.microphoneStream);
      const processor = this.audioContext.createScriptProcessor(4096, 1, 1);
      
      source.connect(processor);
      processor.connect(this.audioContext.destination);

      const sessionPromise = this.ai.live.connect({
        model: "gemini-2.5-flash-native-audio-preview-09-2025",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
          },
          systemInstruction: "You are a helpful Jamaican travel assistant. Speak with a warm, friendly Jamaican accent (Patois-inflected but clear). Help the user with travel tips, local secrets, and cultural info.",
        },
        callbacks: {
          onopen: () => {
            this.onStatusChange('active');
            processor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              // Convert Float32 to Int16 PCM
              const pcmData = new Int16Array(inputData.length);
              for (let i = 0; i < inputData.length; i++) {
                pcmData[i] = Math.max(-1, Math.min(1, inputData[i])) * 0x7FFF;
              }
              const base64Data = btoa(String.fromCharCode(...new Uint8Array(pcmData.buffer)));
              
              sessionPromise.then(s => s.sendRealtimeInput({
                media: { data: base64Data, mimeType: 'audio/pcm;rate=16000' }
              }));
            };
          },
          onmessage: async (message: LiveServerMessage) => {
            if (message.serverContent?.modelTurn?.parts[0]?.inlineData) {
              const base64Audio = message.serverContent.modelTurn.parts[0].inlineData.data;
              this.playAudio(base64Audio);
            }
            if (message.serverContent?.modelTurn?.parts[0]?.text) {
              this.onMessageCallback(message.serverContent.modelTurn.parts[0].text);
            }
          },
          onclose: () => this.stop(),
          onerror: (err) => {
            console.error("Live API Error:", err);
            this.stop();
          }
        }
      });

      this.session = await sessionPromise;
    } catch (error) {
      console.error("Failed to start live session:", error);
      this.stop();
    }
  }

  private async playAudio(base64Data: string) {
    if (!this.audioContext) return;
    const binaryString = atob(base64Data);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    const pcmData = new Int16Array(bytes.buffer);
    const floatData = new Float32Array(pcmData.length);
    for (let i = 0; i < pcmData.length; i++) {
      floatData[i] = pcmData[i] / 0x7FFF;
    }

    const buffer = this.audioContext.createBuffer(1, floatData.length, 16000);
    buffer.getChannelData(0).set(floatData);
    const source = this.audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(this.audioContext.destination);
    source.start();
  }

  stop() {
    this.onStatusChange('idle');
    if (this.microphoneStream) {
      this.microphoneStream.getTracks().forEach(track => track.stop());
      this.microphoneStream = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    if (this.session) {
      this.session.close();
      this.session = null;
    }
  }
}
