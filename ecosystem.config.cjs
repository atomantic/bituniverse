// =============================================================================
// Port Configuration - All ports defined here as single source of truth
// =============================================================================
const PORTS = {
  API: 3233,    // Node.js static file server
  UI: 3218      // Vite dev server (client)
};

module.exports = {
  PORTS, // Export for other configs to reference

  apps: [
    {
      name: 'bituniverse-server',
      script: 'server/index.js',
      cwd: __dirname,
      interpreter: 'node',
      env: {
        NODE_ENV: 'development',
        PORT: PORTS.API,
        HOST: '0.0.0.0'
      },
      watch: false
    },
    {
      name: 'bituniverse-ui',
      // Run the installed Vite CLI directly via Node. PM2 must not infer
      // npm's shebang interpreter, which can point to a retired Node version
      // after a package manager upgrade. Missing Vite fails without downloading.
      script: 'node_modules/vite/bin/vite.js',
      cwd: `${__dirname}/client`,
      interpreter: 'node',
      args: `--host --port ${PORTS.UI} --strictPort`,
      env: {
        NODE_ENV: 'development',
        PORT: PORTS.UI
      },
      watch: false // Vite has HMR
    }
  ]
};
