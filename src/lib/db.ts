import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { usingPreviewData } from "./preview";

// 로컬 개발용 SQLite 연결. 운영 전환 시 같은 테이블 구조로 PostgreSQL에 옮길 수 있게
// 금액은 모두 정수(원), 시간은 ISO 문자열로 저장한다.
type DatabaseCache = { liveboostDb?: DatabaseSync; liveboostSchemaVersion?: number };
const caches = globalThis as typeof globalThis & DatabaseCache & { liveboostPreviewDb?: DatabaseCache };

const migrations: string[] = [
  // 1: 첫 버전 테이블
  `
  CREATE TABLE IF NOT EXISTS sellers (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    passwordHash TEXT NOT NULL, salt TEXT NOT NULL, platforms TEXT NOT NULL, otherPlatform TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, accountId TEXT NOT NULL, expiresAt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS memberships (
    id TEXT PRIMARY KEY, ownerId TEXT NOT NULL, name TEXT NOT NULL, slots INTEGER NOT NULL,
    remaining INTEGER NOT NULL CHECK (remaining BETWEEN 0 AND slots), expiresAt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY, ownerId TEXT NOT NULL, requestKey TEXT NOT NULL, title TEXT NOT NULL, platform TEXT NOT NULL,
    channelUrl TEXT NOT NULL, startsAt TEXT NOT NULL, notes TEXT NOT NULL, offerName TEXT NOT NULL,
    price INTEGER, clickTarget INTEGER, slots INTEGER NOT NULL, membershipId TEXT REFERENCES memberships(id),
    status TEXT NOT NULL, providerReference TEXT, clicks INTEGER, visits INTEGER, orders INTEGER, revenue INTEGER,
    UNIQUE (ownerId, requestKey)
  );
  `,
  // 2: 충전금 지갑, 원장, 결제(PG) 기록, 캠페인 과금 상태
  `
  ALTER TABLE sellers ADD COLUMN createdAt TEXT NOT NULL DEFAULT '';
  ALTER TABLE campaigns ADD COLUMN billing TEXT NOT NULL DEFAULT 'none';
  ALTER TABLE campaigns ADD COLUMN chargedAmount INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE campaigns ADD COLUMN createdAt TEXT NOT NULL DEFAULT '';
  ALTER TABLE campaigns ADD COLUMN adminMemo TEXT NOT NULL DEFAULT '';
  ALTER TABLE memberships ADD COLUMN price INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE memberships ADD COLUMN createdAt TEXT NOT NULL DEFAULT '';
  CREATE TABLE IF NOT EXISTS wallets (
    ownerId TEXT PRIMARY KEY,
    balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
    held INTEGER NOT NULL DEFAULT 0 CHECK (held >= 0),
    updatedAt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ledger (
    id TEXT PRIMARY KEY, ownerId TEXT NOT NULL, type TEXT NOT NULL,
    amount INTEGER NOT NULL, balanceAfter INTEGER NOT NULL, heldAfter INTEGER NOT NULL,
    refType TEXT NOT NULL, refId TEXT NOT NULL, memo TEXT NOT NULL, actor TEXT NOT NULL, createdAt TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ledger_owner ON ledger (ownerId, createdAt);
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY, ownerId TEXT NOT NULL, orderId TEXT NOT NULL UNIQUE, orderName TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0), method TEXT NOT NULL, provider TEXT NOT NULL,
    status TEXT NOT NULL, paymentKey TEXT UNIQUE, refundedAmount INTEGER NOT NULL DEFAULT 0,
    refundRequestedAt TEXT, refundReason TEXT NOT NULL DEFAULT '',
    virtualAccount TEXT, receiptUrl TEXT, failReason TEXT NOT NULL DEFAULT '',
    requestedAt TEXT NOT NULL, approvedAt TEXT, updatedAt TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS payments_owner ON payments (ownerId, requestedAt);
  CREATE TABLE IF NOT EXISTS payment_events (
    id TEXT PRIMARY KEY, paymentId TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL, createdAt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS mock_pg_transactions (
    paymentKey TEXT PRIMARY KEY, checkoutToken TEXT NOT NULL UNIQUE, orderId TEXT NOT NULL UNIQUE,
    orderName TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL, customerName TEXT NOT NULL,
    status TEXT NOT NULL, cancelledAmount INTEGER NOT NULL DEFAULT 0,
    successUrl TEXT NOT NULL, failUrl TEXT NOT NULL, virtualAccount TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
  );
  `,
  // 3: 공개 사이트 콘텐츠와 고객 문의
  `
  CREATE TABLE IF NOT EXISTS site_business (
    id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, representative TEXT NOT NULL,
    registration TEXT NOT NULL, mailOrder TEXT NOT NULL, address TEXT NOT NULL,
    email TEXT NOT NULL, phone TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS site_documents (
    kind TEXT PRIMARY KEY CHECK (kind IN ('terms','privacy')), draft TEXT NOT NULL DEFAULT '',
    body TEXT, updatedAt TEXT, publishedAt TEXT
  );
  CREATE TABLE IF NOT EXISTS site_notices (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0,
    publishedAt TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS service_tickets (
    id TEXT PRIMARY KEY, ownerId TEXT, receiptHash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, email TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('ads','payment','account','technical','other')),
    title TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('new','working','answered','closed')),
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS service_tickets_owner ON service_tickets (ownerId, updatedAt);
  CREATE INDEX IF NOT EXISTS service_tickets_email ON service_tickets (email, createdAt);
  CREATE TABLE IF NOT EXISTS service_messages (
    number INTEGER PRIMARY KEY, ticketId TEXT NOT NULL REFERENCES service_tickets(id),
    author TEXT NOT NULL CHECK (author IN ('visitor','support','note')), body TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS service_messages_ticket ON service_messages (ticketId, number);
  `,
  // 4: 계정 상태, 방송 채널, 광고 이력과 판매 설정
  `
  ALTER TABLE sellers ADD COLUMN suspendedAt TEXT;
  ALTER TABLE campaigns ADD COLUMN creativeUrl TEXT NOT NULL DEFAULT '';
  CREATE TABLE seller_channels (
    id TEXT PRIMARY KEY, ownerId TEXT NOT NULL REFERENCES sellers(id), name TEXT NOT NULL,
    platform TEXT NOT NULL, otherPlatform TEXT NOT NULL, url TEXT NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
  );
  CREATE INDEX seller_channels_owner ON seller_channels (ownerId, updatedAt);
  CREATE TABLE campaign_history (
    id INTEGER PRIMARY KEY, campaignId TEXT NOT NULL REFERENCES campaigns(id), status TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('status','edited','quotePaid','metrics')),
    message TEXT NOT NULL, internalNote TEXT NOT NULL, actor TEXT NOT NULL, createdAt TEXT NOT NULL
  );
  CREATE INDEX campaign_history_campaign ON campaign_history (campaignId, id);
  INSERT INTO campaign_history (campaignId,status,action,message,internalNote,actor,createdAt)
    SELECT id,'requested','status','','','',createdAt FROM campaigns WHERE createdAt <> '';
  CREATE TABLE seller_status_history (
    id INTEGER PRIMARY KEY, sellerId TEXT NOT NULL REFERENCES sellers(id), action TEXT NOT NULL
      CHECK (action IN ('suspended','restored')), reason TEXT NOT NULL, actor TEXT NOT NULL, createdAt TEXT NOT NULL
  );
  CREATE INDEX seller_status_history_seller ON seller_status_history (sellerId, id);
  CREATE TABLE catalog_settings (
    id TEXT PRIMARY KEY, enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
    price INTEGER CHECK (price IS NULL OR price > 0), updatedAt TEXT NOT NULL
  );
  `,
  // 5: 셀러에게 공개되는 환불 반려 사유
  `ALTER TABLE payments ADD COLUMN refundResponse TEXT NOT NULL DEFAULT '';`,
  // 6: 에이전시, 프로필 캐릭터와 광고 과금 당시의 단가
  `
  ALTER TABLE sellers ADD COLUMN role TEXT NOT NULL DEFAULT 'seller' CHECK (role IN ('seller','agency'));
  ALTER TABLE sellers ADD COLUMN agencyId TEXT REFERENCES sellers(id);
  ALTER TABLE sellers ADD COLUMN agencyCode TEXT;
  ALTER TABLE sellers ADD COLUMN inviteKey TEXT;
  ALTER TABLE sellers ADD COLUMN avatar INTEGER NOT NULL DEFAULT 1 CHECK (avatar BETWEEN 1 AND 30);
  UPDATE sellers SET avatar=1+abs(random()%30);
  CREATE UNIQUE INDEX members_agency_code ON sellers(agencyCode);
  CREATE UNIQUE INDEX members_invite_key ON sellers(inviteKey);
  CREATE INDEX members_agency ON sellers(agencyId);
  ALTER TABLE campaigns ADD COLUMN payerId TEXT REFERENCES sellers(id);
  ALTER TABLE campaigns ADD COLUMN offerId TEXT;
  ALTER TABLE campaigns ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0);
  ALTER TABLE campaigns ADD COLUMN unitCost INTEGER;
  ALTER TABLE campaigns ADD COLUMN sellerUnitPrice INTEGER;
  ALTER TABLE campaigns ADD COLUMN payerUnitPrice INTEGER;
  ALTER TABLE campaigns ADD COLUMN mediaProvider TEXT;
  CREATE INDEX campaigns_payer ON campaigns(payerId,startsAt);
  ALTER TABLE catalog_settings ADD COLUMN agencyPrice INTEGER;
  ALTER TABLE catalog_settings ADD COLUMN minQuantity INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE catalog_settings ADD COLUMN maxQuantity INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE media_offer_terms (
    offerId TEXT PRIMARY KEY, provider TEXT NOT NULL CHECK(provider IN ('buzzvil','adpopcorn','mock')),
    unitCost INTEGER NOT NULL CHECK(unitCost >= 0), minQuantity INTEGER NOT NULL CHECK(minQuantity > 0),
    maxQuantity INTEGER NOT NULL CHECK(maxQuantity >= minQuantity), updatedAt TEXT NOT NULL
  );
  CREATE TABLE seller_offer_prices (
    sellerId TEXT NOT NULL REFERENCES sellers(id), offerId TEXT NOT NULL, price INTEGER NOT NULL CHECK(price > 0),
    PRIMARY KEY(sellerId,offerId)
  );
  `,
  // 7: 광고 양식 이력, 작성 중 신청서, 소재와 공급사별 집행 기록
  `
  CREATE TABLE ad_offer_rules (
    offerId TEXT NOT NULL, version INTEGER NOT NULL, form TEXT NOT NULL,
    operations TEXT NOT NULL, updatedAt TEXT NOT NULL, PRIMARY KEY(offerId,version)
  );
  CREATE TABLE ad_drafts (
    authorId TEXT NOT NULL REFERENCES sellers(id), offerId TEXT NOT NULL,
    content TEXT NOT NULL, updatedAt TEXT NOT NULL, PRIMARY KEY(authorId,offerId)
  );
  CREATE TABLE ad_assets (
    id TEXT PRIMARY KEY, authorId TEXT NOT NULL REFERENCES sellers(id),
    name TEXT NOT NULL, mime TEXT NOT NULL, length INTEGER NOT NULL, content BLOB NOT NULL, createdAt TEXT NOT NULL
  );
  CREATE INDEX ad_assets_owner ON ad_assets(authorId,createdAt);
  CREATE TABLE agency_ad_budgets (
    agencyId TEXT NOT NULL REFERENCES sellers(id), sellerId TEXT NOT NULL REFERENCES sellers(id),
    monthlyLimit INTEGER NOT NULL CHECK(monthlyLimit >= 0), updatedAt TEXT NOT NULL, PRIMARY KEY(agencyId,sellerId)
  );
  CREATE TABLE ad_applications (
    campaignId TEXT PRIMARY KEY REFERENCES campaigns(id), form TEXT NOT NULL, answers TEXT NOT NULL,
    assetId TEXT REFERENCES ad_assets(id), settlementMode TEXT NOT NULL, minimum INTEGER NOT NULL, settledBilled INTEGER,
    actualCost INTEGER, settledAt TEXT
  );
  CREATE INDEX ad_applications_asset ON ad_applications(assetId);
  CREATE TABLE ad_deliveries (
    id TEXT PRIMARY KEY, campaignId TEXT NOT NULL REFERENCES campaigns(id), offerId TEXT NOT NULL,
    mode TEXT NOT NULL, provider TEXT NOT NULL, mapping TEXT NOT NULL, status TEXT NOT NULL,
    reference TEXT, externalStatus TEXT, metrics TEXT NOT NULL DEFAULT '{}', series TEXT NOT NULL DEFAULT '[]',
    actualCost INTEGER, reportedCost REAL, updatedAt TEXT NOT NULL, syncedAt TEXT,
    UNIQUE(campaignId,offerId)
  );
  CREATE INDEX ad_deliveries_campaign ON ad_deliveries(campaignId);
  CREATE TABLE ad_delivery_events (
    deliveryId TEXT NOT NULL REFERENCES ad_deliveries(id), requestKey TEXT NOT NULL,
    status TEXT NOT NULL, detail TEXT NOT NULL, createdAt TEXT NOT NULL, publicNote TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(deliveryId,requestKey)
  );
  `,
  // 8: 월정액과 광고 설정 분리 및 수동 접수 건의 독립 리포트 연결
  `
  UPDATE catalog_settings SET id='legacy-premium' WHERE id='premium';
  INSERT INTO catalog_settings(id,enabled,price,updatedAt)
    SELECT 'premium-plan',0,COALESCE(price,799000),updatedAt FROM catalog_settings WHERE id='legacy-premium';
  ALTER TABLE ad_deliveries ADD COLUMN reportReference TEXT;
  UPDATE ad_deliveries SET reportReference=reference WHERE mode='live' AND provider='buzzvil';
  CREATE INDEX ad_delivery_report ON ad_deliveries(provider,reportReference);
  `,
  // 9: 공급사에서 최근 조회한 지표와 운영자가 확인해 입력한 지표 분리
  `
  ALTER TABLE ad_deliveries ADD COLUMN reportMetrics TEXT NOT NULL DEFAULT '{}';
  UPDATE ad_deliveries SET
    reportMetrics=json_patch('{}',json_object('clicks',json_extract(metrics,'$.clicks'),
      'impressions',json_extract(metrics,'$.impressions'),
      'conversions',CASE WHEN instr(reportReference,':')=0 THEN json_extract(metrics,'$.conversions') END)),
    metrics=CASE WHEN instr(reportReference,':')=0 THEN json_remove(metrics,'$.clicks','$.impressions','$.conversions')
      ELSE json_remove(metrics,'$.clicks','$.impressions') END
    WHERE syncedAt IS NOT NULL AND reportReference IS NOT NULL AND syncedAt=updatedAt;
  `,
  // 10: 로그인 세션 값을 해시로만 저장. 이전에 원문으로 저장된 세션은 지우고 다시 로그인하게 한다.
  `
  DELETE FROM sessions;
  CREATE INDEX IF NOT EXISTS session_account ON sessions(accountId);
  `,
];

export function db() {
  const preview = usingPreviewData();
  const local = preview ? (caches.liveboostPreviewDb ??= {}) : caches;
  if (local.liveboostDb && local.liveboostSchemaVersion === migrations.length) return local.liveboostDb;
  let connection = local.liveboostDb;
  if (!connection) {
    const dataRoot = process.env.LIVEBOOST_DATA_DIR || join(process.cwd(), ".data");
    const directory = preview ? join(dataRoot, "preview-demo") : dataRoot;
    mkdirSync(directory, { recursive: true });
    connection = new DatabaseSync(join(directory, "liveboost.sqlite"));
    connection.exec("PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  }
  const currentVersion = connection.prepare("PRAGMA user_version");
  if (Number(currentVersion.get()?.user_version) < migrations.length) {
    connection.exec("BEGIN IMMEDIATE");
    try {
      const startingVersion = Number(currentVersion.get()?.user_version);
      for (let index = startingVersion; index < migrations.length; index += 1) {
        if (index === 1) {
          // 첫 버전 DB에는 user_version 기록이 없으므로 이미 있는 컬럼은 건너뛴다.
          for (const statement of migrations[index].split(";").map((part) => part.trim()).filter(Boolean)) {
            try { connection.exec(statement); } catch (error) {
              if (!(error instanceof Error && /duplicate column/i.test(error.message))) throw error;
            }
          }
        } else {
          connection.exec(migrations[index]);
        }
        if (index === 7 && startingVersion < 7) {
          // 광고 상품 도입 전 저장된 설정은 월정액용으로 확정할 수 있다.
          connection.exec("UPDATE catalog_settings SET enabled=(SELECT enabled FROM catalog_settings WHERE id='legacy-premium') WHERE id='premium-plan'");
        }
        connection.exec(`PRAGMA user_version = ${index + 1}`);
      }
      connection.exec("COMMIT");
    } catch (error) {
      connection.exec("ROLLBACK");
      throw error;
    }
  }
  local.liveboostDb = connection;
  local.liveboostSchemaVersion = migrations.length;
  return connection;
}

export function transaction<T>(run: () => T) {
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    connection.exec("COMMIT");
    return result;
  } catch (error) {
    connection.exec("ROLLBACK");
    throw error;
  }
}

export const nowIso = () => new Date().toISOString();
