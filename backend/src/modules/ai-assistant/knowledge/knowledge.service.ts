import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as path from 'path';
import { loadKnowledgeChunks, searchKnowledge, type KnowledgeChunk, type KnowledgeHit } from './retriever';

@Injectable()
export class AiKnowledgeService {
  private chunks: KnowledgeChunk[] = [];
  private loadedAt: string | null = null;

  constructor(private readonly config: ConfigService) {
    this.reindex();
  }

  knowledgeDir(): string {
    const configured = (this.config.get<string>('aiKnowledgeDir') ?? '').trim();
    if (configured) return configured;
    // Thu tu uu tien: Docker (/app/ai) -> chay tu repo root -> chay tu backend/.
    // Docker image hien chi co /app/dist + /app/prisma, nen can mount ./ai:/app/ai (xem docker-compose).
    const candidates = [
      path.resolve(process.cwd(), 'ai', 'knowledge'),
      path.resolve(process.cwd(), '..', 'ai', 'knowledge'),
      '/app/ai/knowledge',
    ];
    for (const dir of candidates) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const fs = require('fs') as typeof import('fs');
        if (fs.existsSync(dir)) return dir;
      } catch {
        continue;
      }
    }
    // backend chay tu backend/, tri thuc nam o ../ai/knowledge cua repo.
    return path.resolve(process.cwd(), '..', 'ai', 'knowledge');
  }

  reindex(): { chunks: number; dir: string } {
    const dir = this.knowledgeDir();
    try {
      this.chunks = loadKnowledgeChunks(dir);
    } catch {
      this.chunks = [];
    }
    this.loadedAt = new Date().toISOString();
    return { chunks: this.chunks.length, dir };
  }

  search(question: string, topK = 3): KnowledgeHit[] {
    return searchKnowledge(this.chunks, question, topK);
  }

  stats(): { chunks: number; dir: string; loadedAt: string | null } {
    return { chunks: this.chunks.length, dir: this.knowledgeDir(), loadedAt: this.loadedAt };
  }
}
