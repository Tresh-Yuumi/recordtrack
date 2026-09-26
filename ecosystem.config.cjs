module.exports = {
  apps: [{
    name: 'recordtrack-api',
    script: 'server/index.js',
    cwd: '/opt/recordtrack/app',
    instances: 1,
    exec_mode: 'fork',
    max_memory_restart: '150M',
    restart_delay: 2000,
    max_restarts: 10,
    min_uptime: '10s',
    env: {
      NODE_ENV: 'production',
    },
  }],
}
