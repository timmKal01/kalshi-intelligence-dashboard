'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, BarChart3 } from 'lucide-react';
import { apiSend } from '@/lib/client/api';
import { Button, Field, Input, Panel } from '@/components/ui/primitives';

function safeNext(value: string | null): string {
    if (!value) return '/overview';
    if (!value.startsWith('/') || value.startsWith('//')) return '/overview';
    return value;
}

function SignUpForm() {
    const router = useRouter();
    const params = useSearchParams();
    const next = safeNext(params.get('next'));
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function submit() {
        setError(null);
        setBusy(true);
        try {
            await apiSend<{ user: { email: string } }>('/api/auth/sign-up', 'POST', {
                email,
                password,
                name: name.trim() || undefined,
            });
            router.push(next);
            router.refresh();
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'Could not create the account.');
            setBusy(false);
        }
    }

    return (
        <Panel className="w-full max-w-sm">
            <div className="p-5">
                <Link href="/" className="mb-5 inline-flex items-center gap-1.5 text-[11px] text-dim hover:text-ink">
                    <ArrowLeft size={12} /> Back to home
                </Link>
                <h1 className="text-[17px] font-semibold tracking-tight text-ink">Create your account</h1>
                <p className="mt-1 text-[11.5px] leading-relaxed text-dim">
                    New accounts start on the Free plan: 100 markets per explorer query, 3 watchlists and 2 monitor rules.
                </p>
                <form
                    className="mt-4 space-y-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void submit();
                    }}
                >
                    <Field label="Name" hint="Optional">
                        <Input value={name} onChange={setName} placeholder="Your name" />
                    </Field>
                    <Field label="Email">
                        <Input value={email} onChange={setEmail} type="email" placeholder="you@example.com" />
                    </Field>
                    <Field label="Password" hint="At least 10 characters, with a letter and a number.">
                        <Input value={password} onChange={setPassword} type="password" placeholder="Choose a password" />
                    </Field>
                    {error ? <p className="rounded border border-down/30 bg-down/[0.07] px-2.5 py-2 text-[11px] text-down">{error}</p> : null}
                    <Button type="submit" variant="primary" size="md" loading={busy} className="w-full" disabled={!email || !password}>
                        Create account
                    </Button>
                </form>
                <p className="mt-4 text-[11px] text-dim">
                    Already have an account?{' '}
                    <Link href={`/sign-in${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-accent hover:underline">
                        Sign in
                    </Link>
                </p>
            </div>
        </Panel>
    );
}

export default function SignUpPage() {
    return (
        <div className="flex min-h-screen items-center justify-center px-4">
            <div className="w-full max-w-sm">
                <div className="mb-5 flex items-center justify-center gap-2">
                    <span className="grid h-7 w-7 place-items-center rounded-md border border-accent/30 bg-accent/10 text-accent">
                        <BarChart3 size={15} />
                    </span>
                    <span className="text-[13px] font-semibold tracking-tight text-ink">Kalshi Market Intelligence</span>
                </div>
                <Suspense fallback={null}>
                    <SignUpForm />
                </Suspense>
            </div>
        </div>
    );
}
