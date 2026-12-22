import { test } from 'node:test';
import * as chatBelow from '../src/lib/chatBelow.js';
import { chatBelowCases } from './cases/chatBelow.mjs';

chatBelowCases(chatBelow, test);
