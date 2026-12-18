import { CHESSCOM_API } from '$app/env/private';
import type { Database } from '../db/schema';
import { chesscom } from './chesscom';
import type { Source } from './source';

export type SourceId = Database['source'];

export const SOURCES: SourceId[] = ['chesscom'];

export const source = (id: SourceId): Source => ({ chesscom: chesscom(CHESSCOM_API) })[id];

export const isSourceId = (value: unknown): value is SourceId =>
	SOURCES.includes(value as SourceId);
