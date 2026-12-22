import { test } from 'node:test';
import * as passFetch from '../src/lib/passFetch.js';
import { passFetchCases } from './cases/passFetch.mjs';

passFetchCases(passFetch, test);
