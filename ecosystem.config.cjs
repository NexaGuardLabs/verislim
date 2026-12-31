module.exports = {
  apps: [
    {
      name: "verislim",
      script: "./dist/cli.js",
      args: "serve",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
        PORT: 3460,
        VERISLIM_DB_PATH: "./verislim.db",
        REDACT_PII: "false",
      },
    },
  ],
};
