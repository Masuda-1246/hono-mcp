import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPTransport } from '@hono/mcp'
import { Hono } from 'hono'
import { z } from 'zod';

export const app = new Hono()

app.get('/', (c) => {
  return c.text('Hello Hono!')
})

// Your MCP server implementation
const mcpServer = new McpServer({
  name: 'my-mcp-server',
  version: '1.0.0',
})

app.all('/mcp', async (c) => {
  const transport = new StreamableHTTPTransport()
  await mcpServer.connect(transport)
  return transport.handleRequest(c)
})

// 料金表データ - Aurora Standard Instance
const pricingTable = {
  'ondemand': {
    type: 'OnDemand',
    services: [
      { id: 'db-t4g-medium', name: 'db.t4g.medium', basePrice: 0.073, unit: 'USD/時間' },
      { id: 'db-t4g-large', name: 'db.t4g.large', basePrice: 0.146, unit: 'USD/時間' },
      { id: 'db-t3-medium', name: 'db.t3.medium', basePrice: 0.082, unit: 'USD/時間' },
      { id: 'db-t3-large', name: 'db.t3.large', basePrice: 0.164, unit: 'USD/時間' },
    ]
  },
  'provisioned': {
    type: 'Provisioned',
    services: [
      { id: 'db-t4g-medium', name: 'db.t4g.medium', basePrice: Number((0.073 * 0.8).toFixed(4)), unit: 'USD/時間' },
      { id: 'db-t4g-large', name: 'db.t4g.large', basePrice: Number((0.146 * 0.8).toFixed(4)), unit: 'USD/時間' },
      { id: 'db-t3-medium', name: 'db.t3.medium', basePrice: Number((0.082 * 0.8).toFixed(4)), unit: 'USD/時間' },
      { id: 'db-t3-large', name: 'db.t3.large', basePrice: Number((0.164 * 0.8).toFixed(4)), unit: 'USD/時間' },
    ]
  }
};

// 料金表を取得するリソース（テンプレート化）
mcpServer.registerResource(
  'pricing-table',
  new ResourceTemplate('pricing://table/{type}', {
    list: async () => {
      return {
        resources: [
          {
            uri: 'pricing://table/ondemand',
            name: 'ondemand-table',
            description: 'AuroraインスタンスのOnDemand料金情報',
            mimeType: 'application/json'
          },
          {
            uri: 'pricing://table/provisioned',
            name: 'provisioned-table',
            description: 'AuroraインスタンスのProvisioned料金情報',
            mimeType: 'application/json'
          }
        ]
      };
    }
  }),
  {
    name: '料金表',
    description: 'Auroraインスタンスの料金情報（ondemand または provisioned）',
    mimeType: 'application/json'
  },
  async (uri, { type }) => {
    const table = pricingTable[type as keyof typeof pricingTable];
    if (!table) {
      return {
        contents: [{
          uri: uri.href,
          text: JSON.stringify({ error: '無効な料金表タイプです。ondemand または provisioned を指定してください。' }),
          mimeType: 'application/json'
        }]
      };
    }

    return {
      contents: [{
        uri: uri.href,
        text: JSON.stringify(table, null, 2),
        mimeType: 'application/json'
      }]
    };
  }
);

// 料金を計算するツール
mcpServer.registerTool(
  'calculate-pricing',
  {
    title: 'Aurora料金計算ツール',
    description: '時間単価と使用時間から料金を計算します。',
    inputSchema: {
      basePrice: z.number().positive().describe('時間単価（USD）'),
      hours: z.number().min(1).describe('使用時間数'),
      rate: z.number().positive().describe('レート（日本円 = 1ドル）'),
    },
    outputSchema: {
      basePrice: z.number(),
      hours: z.number(),
      total: z.number(),
      totalJPY: z.number(),
    }
  },
  async ({ basePrice, hours, rate }) => {
    const total = Number((basePrice * hours).toFixed(3));
    const totalJPY = Number((total * rate).toFixed(0));
    const output = {
      basePrice,
      hours,
      total,
      totalJPY,
    };

    return {
      content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
      structuredContent: output
    };
  }
);

// Aurora料金計算プロンプト
mcpServer.registerPrompt(
  "aurora-pricing",
  {
    title: "Aurora料金計算",
    description: "Auroraインスタンスの料金を計算します",
    argsSchema: {
      type: z.string().min(1).describe("料金タイプ（例：ondemand または provisioned）"),
    },
  },
  async ({ type }) => {
    const promptText = `
Auroraインスタンスの料金を計算してください。
使用時間: 744時間（1ヶ月）

## 処理フロー
1. 料金表リソース（${type}-table）から料金情報を取得
2. 指定されたインスタンスタイプの時間単価を確認
3. 料金計算ツール（calculate-pricing）で合計費用を計算
   - 入力: basePrice（時間単価）と hours（使用時間）
4. 結果を日本円で表示（レート: 150円 = 1ドル）

## このプロンプトが使用するもの
リソース:
  - ${type}-table
  - pricing://table/${type}

ツール:
  - calculate-pricing
    `;

    return {
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: promptText
        }
      }],
    };
  },
);

