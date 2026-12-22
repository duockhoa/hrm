import axios from 'axios';
import { SapB1ServiceLayerClient } from './sap-b1-service-layer.client';

describe('SAP Service Layer pagination', () => {
  const originalUrl = process.env.SAP_SERVICE_LAYER_URL;
  const originalCompanyDb = process.env.SAP_COMPANY_DB;
  const originalRejectUnauthorized = process.env.SAP_REJECT_UNAUTHORIZED;
  const createAxios = axios.create.bind(axios);
  let get: jest.Mock;
  let post: jest.Mock;

  beforeEach(() => {
    process.env.SAP_REJECT_UNAUTHORIZED = 'false';
    get = jest.fn();
    post = jest.fn().mockResolvedValue({ data: { SessionId: 'test-session' } });
    jest.spyOn(axios, 'create').mockImplementation((config) => {
      const instance = createAxios(config);
      instance.get = get;
      instance.post = post;
      return instance;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalUrl === undefined) delete process.env.SAP_SERVICE_LAYER_URL;
    else process.env.SAP_SERVICE_LAYER_URL = originalUrl;
    if (originalCompanyDb === undefined) delete process.env.SAP_COMPANY_DB;
    else process.env.SAP_COMPANY_DB = originalCompanyDb;
    if (originalRejectUnauthorized === undefined)
      delete process.env.SAP_REJECT_UNAUTHORIZED;
    else process.env.SAP_REJECT_UNAUTHORIZED = originalRejectUnauthorized;
  });

  it.each(['false', 'true'])(
    'uses the connector TLS setting %s for personal login',
    async (setting) => {
      process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
      process.env.SAP_COMPANY_DB = 'test-company';
      process.env.SAP_REJECT_UNAUTHORIZED = setting;
      post.mockResolvedValueOnce({
        data: { SessionId: 'personal-session', SessionTimeout: 30 },
        headers: {},
      });

      await expect(
        new SapB1ServiceLayerClient().loginPersonal('personal-user', 'password'),
      ).resolves.toMatchObject({ session: { sessionId: 'personal-session' } });
      expect(post).toHaveBeenCalledWith(
        'Login',
        {
          CompanyDB: 'test-company',
          UserName: 'personal-user',
          Password: 'password',
        },
        expect.objectContaining({
          maxRedirects: 0,
          httpsAgent: expect.objectContaining({
            options: expect.objectContaining({
              rejectUnauthorized: setting === 'true',
            }),
          }),
        }),
      );
    },
  );

  it.each([
    ['v1', 'odata.nextLink', '/b1s/v1/Items?$skip=1'],
    ['v2', '@odata.nextLink', 'Items?$skip=1'],
    ['v2', '@odata.nextLink', '?$skip=1'],
    ['v2', '@odata.nextLink', 'https://sap.test/b1s/v2/Items?$skip=1'],
  ])('follows %s pagination with %s at %s', async (version, key, link) => {
    process.env.SAP_SERVICE_LAYER_URL = `https://sap.test/b1s/${version}/`;
    get
      .mockResolvedValueOnce({ data: { value: ['A'], [key]: link } })
      .mockResolvedValueOnce({ data: { value: ['B'] } });

    await expect(new SapB1ServiceLayerClient().getItems()).resolves.toEqual([
      'A',
      'B',
    ]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenNthCalledWith(
      2,
      `https://sap.test/b1s/${version}/Items?$skip=1`,
      expect.objectContaining({
        headers: expect.objectContaining({ Cookie: 'B1SESSION=test-session' }),
      }),
    );
  });

  it('rejects a continuation on another origin', async () => {
    process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
    get.mockResolvedValueOnce({
      data: {
        value: ['A'],
        '@odata.nextLink': 'https://elsewhere.test/b1s/v2/Items?$skip=1',
      },
    });

    await expect(new SapB1ServiceLayerClient().getItems()).rejects.toThrow(
      'different origin',
    );
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('lists open purchase receipt drafts across SAP pages without conflating duplicate document numbers', async () => {
    process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
    get
      .mockResolvedValueOnce({
        data: {
          value: [
            {
              DocEntry: 10385,
              DocNum: 4781,
              DocumentLines: [
                {
                  LineNum: 0,
                  ItemCode: 'BB01147',
                  ItemDescription: 'Nhãn',
                  Quantity: 12500,
                },
                {
                  LineNum: 1,
                  ItemCode: 'NL00749',
                  ItemDescription: 'Mạch môn',
                  Quantity: 0,
                },
              ],
            },
          ],
          '@odata.nextLink': 'Drafts?$skip=1',
        },
      })
      .mockResolvedValueOnce({
        data: { value: [{ DocEntry: 10386, DocNum: 4781, DocumentLines: [] }] },
      });

    await expect(
      new SapB1ServiceLayerClient().getPurchaseGoodsReceiptDrafts(),
    ).resolves.toMatchObject([
      {
        docEntry: 10385,
        docNum: 4781,
        lineCount: 2,
        lines: [
          {
            lineNumber: 0,
            itemCode: 'BB01147',
            description: 'Nhãn',
            quantity: 12500,
          },
          {
            lineNumber: 1,
            itemCode: 'NL00749',
            description: 'Mạch môn',
            quantity: 0,
          },
        ],
      },
      { docEntry: 10386, docNum: 4781, lineCount: 0, lines: [] },
    ]);
    const query = new URL(
      get.mock.calls[0][0],
      process.env.SAP_SERVICE_LAYER_URL,
    );
    expect(query.pathname).toBe('/b1s/v2/Drafts');
    expect(query.searchParams.get('$filter')).toBe(
      "DocObjectCode eq 'oPurchaseDeliveryNotes' and DocumentStatus eq 'bost_Open' and AuthorizationStatus eq 'dasWithout'",
    );
    expect(query.searchParams.get('$orderby')).toBe('DocEntry asc');
    expect(query.searchParams.get('$select')?.split(',')).toContain(
      'DocumentLines',
    );
    expect(get.mock.calls[1][0]).toBe('https://sap.test/b1s/v2/Drafts?$skip=1');
  });

  it('matches the exact item code on any line of a receipt draft', async () => {
    process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
    get.mockResolvedValue({
      data: {
        value: [
          { DocEntry: 1, DocumentLines: [{ ItemCode: 'NL0010' }] },
          {
            DocEntry: 2,
            DocumentLines: [{ ItemCode: 'OTHER' }, { ItemCode: ' nl001 ' }],
          },
          { DocEntry: 3, DocumentLines: [] },
        ],
      },
    });

    await expect(
      new SapB1ServiceLayerClient().getPurchaseGoodsReceiptDrafts('NL001'),
    ).resolves.toMatchObject([{ docEntry: 2 }]);
  });

  it('loads a receipt draft by DocEntry and rejects other draft object types', async () => {
    process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
    get
      .mockResolvedValueOnce({
        data: {
          DocEntry: 4781,
          DocNum: 2519,
          DocObjectCode: 'oPurchaseDeliveryNotes',
          DocumentStatus: 'bost_Close',
          DocumentLines: [
            { LineNum: 0, ItemCode: 'NL00464', Quantity: 3000, MeasureUnit: 'Gam' },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: { DocEntry: 4782, DocObjectCode: 'oPurchaseOrders' },
      });

    const client = new SapB1ServiceLayerClient();
    await expect(client.getPurchaseGoodsReceiptDraft(4781)).resolves.toMatchObject(
      {
        docEntry: 4781,
        docNum: 2519,
        documentStatus: 'bost_Close',
        lines: [{ lineNumber: 0, itemCode: 'NL00464', quantity: 3000, unit: 'Gam' }],
      },
    );
    expect(get.mock.calls[0][0]).toBe('Drafts(4781)');
    await expect(client.getPurchaseGoodsReceiptDraft(4782)).resolves.toBeNull();
  });

  it('uses the personal session and sticky route without falling back after expiry', async () => {
    process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
    get.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 401 },
    });
    const client = new SapB1ServiceLayerClient();
    await expect(
      client.getReceiptItemTracking('TP001', {
        sessionId: 'personal-session',
        routeId: '.node1',
      }),
    ).rejects.toMatchObject({ response: { status: 401 } });
    expect(get).toHaveBeenCalledWith(
      "Items('TP001')?$select=ManageBatchNumbers,ManageSerialNumbers",
      expect.objectContaining({
        maxRedirects: 0,
        headers: expect.objectContaining({
          Cookie: 'B1SESSION=personal-session; ROUTEID=.node1',
        }),
        httpsAgent: expect.objectContaining({
          options: expect.objectContaining({ rejectUnauthorized: false }),
        }),
      }),
    );
    expect(post).not.toHaveBeenCalled();
  });

  const localOrder = {
    id: 3353,
    item_code: 'TP001',
    lot_no: '001',
    production_order_code: 'TP001-001-3353',
  };

  it('uses the SAP internal key and groups matching lines across pages by receipt', async () => {
    process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
    const header = { DocEntry: 8, DocNum: 42, DocDate: '2026-11-24' };
    const line = { BaseEntry: 3599, BaseType: 202, LineNum: 0 };
    const row = (receipt: typeof header, detail: typeof line) => ({
      InventoryGenEntries: receipt,
      'InventoryGenEntries/DocumentLines': detail,
    });
    get
      .mockResolvedValueOnce({
        data: {
          value: [
            {
              AbsoluteEntry: 3353,
              DocumentNumber: 3353,
              ItemNo: 'TP002',
              U_SL: '001',
            },
            {
              AbsoluteEntry: 3599,
              DocumentNumber: 3353,
              ItemNo: 'TP001',
              U_SL: '001',
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          value: [row(header, line)],
          '@odata.nextLink': '?$skip=1',
        },
      })
      .mockResolvedValueOnce({
        data: {
          value: [
            row(header, { ...line, LineNum: 1 }),
            row(header, { ...line, BaseEntry: 3353 }),
            row({ ...header, DocEntry: 7 }, line),
          ],
        },
      });

    const receipts = await new SapB1ServiceLayerClient().getProductionReceipts(
      localOrder,
    );
    expect(
      receipts?.map(({ DocEntry, DocumentLines }) => [
        DocEntry,
        DocumentLines.map(({ LineNum }) => LineNum),
      ]),
    ).toEqual([
      [8, [0, 1]],
      [7, [0]],
    ]);
    expect(decodeURIComponent(get.mock.calls[1][0])).toContain(
      '/BaseEntry eq 3599',
    );
    expect(decodeURIComponent(get.mock.calls[1][0])).toContain(
      '/BaseType eq 202',
    );
  });

  it('does not request receipts for a different lot with the same SAP document number', async () => {
    process.env.SAP_SERVICE_LAYER_URL = 'https://sap.test/b1s/v2/';
    get.mockResolvedValueOnce({
      data: {
        value: [
          {
            AbsoluteEntry: 3353,
            DocumentNumber: 3353,
            ItemNo: 'TP001',
            U_SL: '002',
          },
        ],
      },
    });

    await expect(
      new SapB1ServiceLayerClient().getProductionReceipts(localOrder),
    ).resolves.toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
