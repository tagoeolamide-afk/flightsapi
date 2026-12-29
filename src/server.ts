import { createApp } from './app.js'
import { config } from './config.js'
import { db } from './db/client.js'

createApp(db).listen(config.port, (error) => {
  if (error) throw error
  console.log(`Flights API listening on http://localhost:${config.port}/api/v1`)
})
