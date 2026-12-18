const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: 'tests/e2e', timeout: 30000, retries: 0, reporter: [['list']],
  use: { baseURL: 'http://localhost:4173', serviceWorkers: 'block' },
  webServer: { command: 'node tests/server.js 4173', url: 'http://localhost:4173/index.html', reuseExistingServer: true },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /(mobile|tablette)\.spec/ },
    { name: 'mobile', use: { ...devices['Pixel 5'] }, testMatch: /mobile\.spec/ },
    { name: 'tablette', use: { ...devices['Galaxy Tab S4'] }, testMatch: /tablette\.spec/ },                  // tablette en portrait (712 px)
    { name: 'tablette-paysage', use: { ...devices['Galaxy Tab S4 landscape'] }, testMatch: /tablette\.spec/ }   // tablette en paysage
  ]
});
