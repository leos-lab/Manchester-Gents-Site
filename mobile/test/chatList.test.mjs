import { test } from 'node:test';
import * as chatList from '../src/lib/chatList.js';
import { chatListCases } from './cases/chatList.mjs';

chatListCases(chatList, test);
