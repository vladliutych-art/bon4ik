import type { Module } from '../types';
import { m1 } from './m1';
import { m2 } from './m2';
import { m3 } from './m3';
import { m4 } from './m4';
import { m5 } from './m5';
import { m6 } from './m6';
import { m7 } from './m7';
import { m8 } from './m8';
import { m9 } from './m9';

// Порядок пути: от простого к сложному — фьючерсы ближе к концу, после риска, психологии и анализа.
export const COURSE: Module[] = [m1, m2, m3, m9, m7, m5, m6, m4, m8];
