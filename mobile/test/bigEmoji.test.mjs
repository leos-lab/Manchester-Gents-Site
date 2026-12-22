import { test } from 'node:test';
import * as app from '../src/lib/bigEmoji.js';
import { bigEmojiCases } from './cases/bigEmoji.mjs';

bigEmojiCases(test, app);
