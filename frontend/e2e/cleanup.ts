import { MongoClient } from 'mongodb'
export default async function cleanup() {
  if (process.env.E2E_BASE_URL) return
  const database = process.env.SPRINTFORGE_E2E_DATABASE
  if (!database?.startsWith('sprintforge_test_e2e_'))
    throw new Error(
      'Refusing to drop a database without an isolated E2E prefix.',
    )
  const mongo = new MongoClient(
    process.env.Mongo__ConnectionString ?? 'mongodb://127.0.0.1:27017',
  )
  try {
    await mongo.connect()
    await mongo.db(database).dropDatabase()
  } finally {
    await mongo.close()
  }
}
