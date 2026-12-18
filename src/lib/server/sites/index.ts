import { CHESSCOM_API } from '$app/env/private';
import type { Player } from '../db/schema';
import { chesscom } from './chesscom';
import type { Site } from './site';

export type SiteId = Player['site'];

export const site = (id: SiteId): Site => ({ chesscom: chesscom(CHESSCOM_API) })[id];

export const isSiteId = (value: unknown): value is SiteId => value === 'chesscom';
