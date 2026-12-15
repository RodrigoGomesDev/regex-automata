import { useMemo } from 'react';
import { compile, RegexError, RegexSyntaxError, type Compiled } from '../../core';

export type CompileResult =
  | { ok: true; compiled: Compiled }
  | { ok: false; message: string; position: number | null; length: number };

export function useCompiled(pattern: string): CompileResult {
  return useMemo(() => {
    try {
      return { ok: true, compiled: compile(pattern) };
    } catch (error) {
      if (error instanceof RegexSyntaxError) {
        return { ok: false, message: error.reason, position: error.position, length: error.length };
      }
      if (error instanceof RegexError) return { ok: false, message: error.message, position: null, length: 0 };
      throw error;
    }
  }, [pattern]);
}
