import { test } from 'node:test';
import * as chatWindow from '../src/lib/chatWindow.js';
import * as chatSearch from '../src/lib/chatSearch.js';
import { chatWindowCases } from './cases/chatWindow.mjs';
import { chatSearchCases } from './cases/chatSearch.mjs';

chatWindowCases(chatWindow, test);
chatSearchCases(chatSearch, test);
