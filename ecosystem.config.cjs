// =============================================================================
// Port Configuration - All ports defined here as single source of truth
// =============================================================================
const PORTS = {
  API: 3233,    // Express API server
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
      // Vite dev server. `npm exec --no` fails if vite is not installed
      // instead of downloading it, and --host lets tailnet clients reach it.
      script: 'npm',
      cwd: `${__dirname}/client`,
      args: `exec --no -- vite --host --port ${PORTS.UI} --strictPort`,
      env: {
        NODE_ENV: 'development',
        PORT: PORTS.UI
      },
      watch: false // Vite has HMR
    }
  ]
};
