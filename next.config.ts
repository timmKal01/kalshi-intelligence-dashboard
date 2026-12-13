import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
    reactStrictMode: true,
    poweredByHeader: false,
    serverExternalPackages: [],
    experimental: {
        // Server actions are not used; route handlers hold every privileged call.
    },
};

export default nextConfig;
