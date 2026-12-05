import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AudioHttpError, retryAudioRequest } from '../common/audio-request-retry';

@Injectable()
export class OpenAiTranscriptionService {
  constructor(private readonly config: ConfigService) {}

  async transcribe(audio: File): Promise<string | null> {
    const apiKey = this.config.get<string>('OPENAI_API_KEY');
    if (!apiKey) throw new Error('Audio transcription is unavailable');

    const body = new FormData();
    body.set('file', audio);
    body.set('model', 'gpt-transcribe');
    return retryAudioRequest(async (signal) => {
      const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body,
        redirect: 'error',
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new AudioHttpError(response, 'Audio transcription failed');
      }
      const { text } = await response.json() as { text?: string };
      return typeof text === 'string' ? text.trim() || null : null;
    }, 20_000, 35_000);
  }
}
