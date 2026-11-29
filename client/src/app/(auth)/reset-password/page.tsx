'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { verifyPasswordResetCode, confirmPasswordReset } from 'firebase/auth';
import { auth } from '../../../lib/firebase';
import { passwordResetError, resetActionCode } from '../../../lib/passwordReset';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock, ChevronRight, ArrowLeft } from 'lucide-react';
import MagneticButton from '../../../components/shared/MagneticButton';
import SpotlightCard from '../../../components/shared/SpotlightCard';
import BrandLogo from '../../../components/shared/BrandLogo';

const resetPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters long'),
  confirmPassword: z.string().min(6, 'Confirm password must be at least 6 characters long'),
}).refine(data => data.password === data.confirmPassword, {
  message: "Passwords must match",
  path: ["confirmPassword"],
});

type ResetPasswordFields = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    let active = true;
    const actionCode = resetActionCode(window.location.search);
    if (!actionCode) {
      setError('This password reset link is invalid. Request a new link to continue.');
      setChecking(false);
      return;
    }
    verifyPasswordResetCode(auth, actionCode).then(address => {
      if (active) { setCode(actionCode); setEmail(address); }
    }).catch(cause => { if (active) setError(passwordResetError(cause)); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFields>({
    resolver: zodResolver(resetPasswordSchema),
  });

  const onSubmit = async (data: ResetPasswordFields) => {
    setError('');
    if (!code || done || checking) return;
    try {
      await confirmPasswordReset(auth, code, data.password);
      setDone(true);
      setCode('');
      // Remove the one-time recovery credential from browser history.
      window.history.replaceState(null, '', '/reset-password');
    } catch (cause) { setError(passwordResetError(cause)); }
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-12 sm:p-8 bg-background text-text-primary overflow-hidden">
      {/* Fine background grid */}
      <div className="absolute inset-0 mat-grid opacity-20 pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <div className="mb-6"><BrandLogo size="lg" homeLink priority /></div>
        <div className="mb-6 flex justify-between items-center font-mono text-[10px] font-bold">
          <Link href="/login" className="text-text-secondary hover:text-primary transition-colors flex items-center gap-1.5 uppercase">
            <ArrowLeft className="h-4 w-4" /> BACK TO LOGIN
          </Link>
          <div className="flex items-center gap-2">
            <svg className="h-4 w-4 text-primary" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5" className="fill-none stroke-current stroke-2" />
              <polygon points="12 6 18 10 18 14 12 18 6 14 6 10" />
            </svg>
            <span className="text-text-primary uppercase">SECURITY</span>
          </div>
        </div>

        <div className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-display font-black uppercase tracking-wide">
            ENTER NEW PASSWORD
          </h1>
          <p className="text-text-secondary text-xs mt-2">
            {email ? `Choose a new password for ${email}.` : 'Open the recovery link from your Firebase password reset email.'}
          </p>
        </div>

        <SpotlightCard className="bg-secondary p-6 sm:p-8 border border-border rounded-sm">
          {checking ? <p role="status">Checking your recovery link…</p> : done ? <div role="status">
            <h3 className="font-bold text-success">Your password has been updated.</h3>
            <Link href="/login" className="mt-4 inline-block text-text-primary underline">Sign in with your new password</Link>
          </div> : <>
          {error && <div role="alert" className="mb-5 text-sm text-danger">{error} <Link href="/forgot-password" className="underline">Request a new recovery link</Link></div>}
          {code && <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
            
            {/* Password */}
            <div className="flex flex-col gap-2">
              <label htmlFor="new-password" className="text-[10px] font-bold text-text-secondary uppercase tracking-widest font-mono">New Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-5.5 w-5.5 text-text-secondary" />
                <input
                  type="password"
                  id="new-password"
                  autoComplete="new-password"
                  {...register('password')}
                  className="w-full bg-surface border border-border-strong rounded-md pl-11 pr-4 py-3 text-sm text-text-primary focus:outline-none focus:border-primary transition-all font-sans"
                  placeholder="••••••••"
                />
              </div>
              {errors.password && (
                <span className="text-[10px] text-primary font-mono font-bold mt-1 uppercase">{errors.password.message}</span>
              )}
            </div>

            {/* Confirm Password */}
            <div className="flex flex-col gap-2">
              <label htmlFor="confirm-password" className="text-[10px] font-bold text-text-secondary uppercase tracking-widest font-mono">Confirm New Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-5.5 w-5.5 text-text-secondary" />
                <input
                  type="password"
                  id="confirm-password"
                  autoComplete="new-password"
                  {...register('confirmPassword')}
                  className="w-full bg-surface border border-border-strong rounded-md pl-11 pr-4 py-3 text-sm text-text-primary focus:outline-none focus:border-primary transition-all font-sans"
                  placeholder="••••••••"
                />
              </div>
              {errors.confirmPassword && (
                <span className="text-[10px] text-primary font-mono font-bold mt-1 uppercase">{errors.confirmPassword.message}</span>
              )}
            </div>

            <MagneticButton
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-accent hover:bg-accent-hover text-accent-ink py-3.5 rounded-sm font-bold font-mono tracking-wider text-xs uppercase mt-2"
            >
              {isSubmitting ? 'SAVING...' : 'UPDATE PASSWORD'} <ChevronRight className="h-4.5 w-4.5 ml-1 inline" />
            </MagneticButton>
          </form>}
          </>}
        </SpotlightCard>
      </div>
    </main>
  );
}
