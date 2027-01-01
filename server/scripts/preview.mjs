import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import mongoose from 'mongoose'
import User from '../src/models/user.model.js'
import Account from '../src/models/account.model.js'
import AccountEvidence from '../src/models/account-evidence.model.js'
import AccountAction from '../src/models/account-action.model.js'
import Subscription from '../src/models/subscription.model.js'
import BreachReport from '../src/models/breach-report.model.js'
import OrderEvent from '../src/models/order-event.model.js'
import PrivacyRequest from '../src/models/privacy-request.model.js'

const DATABASE_PORT = 27199
const API_PORT = 5055
const SITE = 'http://localhost:4190'
const uri = `mongodb://127.0.0.1:${DATABASE_PORT}/owntrace_preview`
const folder = join(tmpdir(), 'owntrace-preview')
rmSync(folder, { recursive: true, force: true })
mkdirSync(folder)
const children = []

function start(command, args, options = {}) {
  const child = spawn(command, args, { stdio: 'inherit', ...options })
  children.push(child)
  return child
}

const DAY = 86_400_000
const ago = (days) => new Date(Date.now() - days * DAY)
const services = [
  ['Netflix', 'netflix.com', 96, 'ACTIVE', 2100, 6, ['WELCOME', 'SUBSCRIPTION', 'PAYMENT']],
  ['Spotify', 'spotify.com', 94, 'ACTIVE', 1900, 11, ['ACCOUNT_CREATED', 'PAYMENT']],
  ['Notion', 'notion.so', 91, 'ACTIVE', 900, 3, ['ACCOUNT_VERIFICATION', 'LOGIN_ALERT', 'PAYMENT']],
  ['LinkedIn', 'linkedin.com', 95, 'ACTIVE', 2600, 2, ['WELCOME', 'LOGIN_ALERT', 'SECURITY_ALERT']],
  ['Adobe', 'adobe.com', 88, 'POSSIBLY_DORMANT', 1500, 240, ['ACCOUNT_CREATED', 'SUBSCRIPTION', 'PAYMENT']],
  ['Canva', 'canva.com', 82, 'POSSIBLY_DORMANT', 1700, 430, ['WELCOME', 'LOGIN_ALERT']],
  ['Dropbox', 'dropbox.com', 79, 'DORMANT', 2900, 1100, ['ACCOUNT_CREATED', 'PASSWORD_RESET']],
  ['GitHub', 'github.com', 97, 'ACTIVE', 2200, 1, ['ACCOUNT_VERIFICATION', 'LOGIN_ALERT', 'SECURITY_ALERT']],
  ['Amazon', 'amazon.in', 93, 'ACTIVE', 2700, 4, ['WELCOME', 'OTP', 'PAYMENT']],
  ['Figma', 'figma.com', 86, 'ACTIVE', 800, 19, ['ACCOUNT_VERIFICATION', 'LOGIN_ALERT']],
  ['Medium', 'medium.com', 64, 'DORMANT', 2400, 900, ['WELCOME']],
  ['Quora', 'quora.com', 58, 'DORMANT', 3000, 1300, ['ACCOUNT_CREATED']],
  ['Swiggy', 'swiggy.com', 84, 'ACTIVE', 1300, 8, ['OTP', 'PAYMENT']],
  ['Coursera', 'coursera.org', 77, 'POSSIBLY_DORMANT', 1600, 520, ['WELCOME', 'PAYMENT']],
]
const plans = [
  ['Netflix', 'netflix.com', 64900, 'MONTHLY', 14],
  ['Spotify', 'spotify.com', 11900, 'MONTHLY', 9],
  ['Notion', 'notion.so', 83000, 'MONTHLY', 21],
  ['Adobe', 'adobe.com', 191500, 'YEARLY', 38],
  ['Amazon', 'amazon.in', 149900, 'YEARLY', 160],
]
const reviews = [
  ['LinkedIn', 'REVIEW_SIGN_IN', 'Review a LinkedIn sign-in', 'Check whether you recognise the latest sign-in alert.', 'A security alert arrived from linkedin.com two days ago.', 'HIGH', 3],
  ['Adobe', 'REVIEW_ACCOUNT', 'Review your Adobe account', 'Decide whether you still use this service.', 'The last supporting signal is about eight months old.', 'MEDIUM', 2],
  ['Dropbox', 'CONSIDER_DELETION', 'Consider closing Dropbox', 'An unused account can still hold your files and details.', 'No supporting signal for about three years.', 'MEDIUM', 2],
  ['Quora', 'CONSIDER_DELETION', 'Consider closing Quora', 'Close the account with the service if you no longer need it.', 'No supporting signal for more than three years.', 'LOW', 1],
]
const parcels = [
  ['Amazon', 'amazon.in', 'shipped', 'SAMPLE-1042', 129900, 1, 'Your order has shipped.'],
  ['Swiggy', 'swiggy.com', 'delivered', 'SAMPLE-0977', 34800, 3, 'Your order was delivered.'],
  ['Amazon', 'amazon.in', 'delivered', 'SAMPLE-0931', 59900, 12, 'Your order was delivered.'],
]

async function fillWorkspace(userId) {
  const connectionId = new mongoose.Types.ObjectId()
  const accounts = await Account.insertMany(services.map(([serviceName, domain, score, dormantStatus, first, last, classes]) => ({
    userId, serviceKey: domain, serviceName, primaryDomain: domain, confidenceScore: score,
    confidenceLevel: score > 89 ? 'CONFIRMED' : score > 74 ? 'LIKELY' : 'POSSIBLE',
    evidenceCount: classes.length, ownershipEvidenceCount: classes.length, evidenceClasses: classes,
    firstSeenAt: ago(first), lastSeenAt: ago(last), lastOwnershipEvidenceAt: ago(last), dormantStatus,
    dormantReason: 'Based on the date of the last supporting signal.', lastEvaluatedAt: ago(0),
  })))
  const byName = new Map(accounts.map((account) => [account.serviceName, account]))
  await AccountEvidence.insertMany(services.flatMap(([name, domain, , , first, last, classes]) => classes.map((evidenceClass, index) => ({
    userId, accountId: byName.get(name)._id, connectionId, gmailSignalId: new mongoose.Types.ObjectId(), evidenceClass,
    evidenceWeight: 30, ownershipSignal: true, reasonCode: 'SAMPLE_RECORD', sourceDomain: domain,
    occurredAt: ago(classes.length === 1 ? last : first + ((last - first) * index) / (classes.length - 1)),
  }))))
  await Subscription.insertMany(plans.map(([serviceName, domain, amountMinor, billingCycle, renewal]) => ({
    userId, serviceKey: domain, serviceName, primaryDomain: domain, amountMinor, currency: 'INR', billingCycle,
    confidenceLevel: 'LIKELY', confidenceScore: 85, basis: ['PAYMENT', 'SUBSCRIPTION'], evidenceCount: 6,
    firstSeenAt: ago(700), lastSeenAt: ago(12), lastPaymentAt: ago(12), nextRenewalAt: ago(-renewal), renewalIsEstimated: true,
  })))
  await AccountAction.insertMany(reviews.map(([name, type, title, description, reason, priority, priorityRank]) => ({
    userId, accountId: byName.get(name)._id, type, title, description, reason, priority, priorityRank, lastEvaluatedAt: ago(0),
  })))
  await OrderEvent.insertMany(parcels.map(([merchantName, merchantDomain, status, orderReference, amountMinor, days, summary]) => ({
    userId, connectionId, provider: 'gmail', messageIdHash: randomBytes(16).toString('hex'), fingerprint: randomBytes(16).toString('hex'),
    merchantName, merchantDomain, status, orderReference, amountMinor, currency: 'INR', summary, occurredAt: ago(days), policyVersion: 1,
  })))
  await PrivacyRequest.create({ userId, serviceName: 'Quora', requestType: 'DELETE', status: 'DRAFT', notes: 'Sample request' })
  await BreachReport.create({ userId, breaches: [{ name: 'Sample breach record' }], lastCheckedAt: ago(0), nextCheckAt: ago(-30) })
}

async function fillNewWorkspaces() {
  const filled = await BreachReport.distinct('userId')
  for (const user of await User.find({ _id: { $nin: filled } }).select('_id')) await fillWorkspace(user._id)
}

async function stop() {
  children.reverse().forEach((child) => child.kill())
  await mongoose.disconnect().catch(() => {})
  setTimeout(() => {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
    process.exit(0)
  }, 1500)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

start(join(homedir(), '.cache/mongodb-binaries/mongod-x64-win32-8.2.6.exe'),
  ['--dbpath', folder, '--port', String(DATABASE_PORT), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'ignore' })
await mongoose.connect(uri, { serverSelectionTimeoutMS: 30_000 })
await Promise.all([User.init(), Account.init(), BreachReport.init()])

const { PATH, Path, SystemRoot, TEMP, TMP, USERPROFILE, HOMEDRIVE, HOMEPATH } = process.env
start(process.execPath, ['src/server.js'], {
  cwd: new URL('..', import.meta.url),
  env: {
    PATH: PATH || Path, SystemRoot, TEMP, TMP, USERPROFILE, HOMEDRIVE, HOMEPATH,
    NODE_ENV: 'development', PORT: String(API_PORT), MONGO_URI: uri, TRUST_PROXY: 'false',
    CLIENT_APP_URL: SITE, CLIENT_ORIGINS: SITE,
    JWT_SECRET: randomBytes(48).toString('base64url'), TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  },
})
start(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '4190', '--strictPort', '--host', 'localhost'], {
  cwd: new URL('../../client/', import.meta.url),
  env: { ...process.env, OWNTRACE_API_PROXY: `http://127.0.0.1:${API_PORT}` },
})
setInterval(() => fillNewWorkspaces().catch((error) => console.error('Sample records failed:', error.message)), 700)
