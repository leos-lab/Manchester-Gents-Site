// Unit tests for lib/registerErrors.js (npm run test:unit): sign-up errors
// come back as plain words with the field they're about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerValidationError, REGISTER_FALLBACK } from '../lib/registerErrors.js';

const zodError = (issue) => ({ name: 'ZodError', issues: [issue] });

test('our own schema messages pass through with their field', () => {
  assert.deepEqual(
    registerValidationError(
      zodError({ code: 'custom', path: ['preferredName'], message: 'Please provide a preferred name if you do not want your first name displayed.' })
    ),
    {
      error: 'Please provide a preferred name if you do not want your first name displayed.',
      field: 'preferredName'
    }
  );
});

test('Zod wording is replaced per field', () => {
  assert.deepEqual(registerValidationError(zodError({ code: 'invalid_string', path: ['email'], message: 'Invalid email' })), {
    error: 'Enter a valid email address.',
    field: 'email'
  });
  assert.equal(
    registerValidationError(zodError({ code: 'too_small', path: ['password'], message: 'String must contain at least 8 character(s)' })).error,
    'Use at least 8 characters for your password.'
  );
  assert.equal(
    registerValidationError(zodError({ code: 'too_big', path: ['password'], message: 'String must contain at most 200 character(s)' })).error,
    'That password is too long.'
  );
  assert.equal(
    registerValidationError(zodError({ code: 'invalid_type', path: ['shareFirstName'], message: 'Required' })).error,
    'Choose whether to show your first name.'
  );
});

test('unknown fields fall back to a plain message', () => {
  assert.deepEqual(registerValidationError(zodError({ code: 'invalid_type', path: ['mystery'], message: 'Required' })), {
    error: REGISTER_FALLBACK,
    field: 'mystery'
  });
  assert.deepEqual(registerValidationError({ name: 'ZodError', issues: [] }), { error: REGISTER_FALLBACK, field: null });
});
