import {
  apiRoutes,
  emptyQuerySchema,
  onlineCheckoutSchema,
  onlineInvoicePreviewSchema,
  onlineInvoiceSubmitSchema,
  onlineOrderCancelSchema,
  onlineOrderParamsSchema,
  merchantOnlineOrdersQuerySchema,
  onlineOrderSubmitSchema,
  shopperLoginSchema,
  shopperOrdersQuerySchema,
  saveOnlineShopperProfileSchema,
  shopperRegisterSchema,
  storefrontParamsSchema,
} from "@pos/contracts";
import { Router, type RequestHandler } from "express";
import { authenticate, requireRole } from "../../http/auth.ts";
import { requireContext } from "../../http/context.ts";
import { validateBody, validateQuery } from "../../http/validate.ts";
import {
  getShopperOrder,
  listShopperOrders,
  quoteCheckout,
  submitOnlineOrder,
} from "./checkout.service.ts";
import {
  cancelMerchantOrder,
  getMerchantOrder,
  listMerchantOrders,
  postOrderInvoice,
  previewOrderInvoice,
} from "./merchant-orders.service.ts";
import { authenticateShopper, loginShopper, registerShopper } from "./shopper-auth.service.ts";
import { getShopperProfile, saveShopperProfile } from "./shopper-profile.service.ts";

export const shopperRouter: Router = Router();
export const merchantOrdersRouter: Router = Router();

const noStore: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
};
shopperRouter.use(noStore);
merchantOrdersRouter.use(noStore, authenticate);

const store = apiRoutes.storefronts;
shopperRouter.post(
  store.register,
  validateQuery(emptyQuerySchema),
  validateBody(shopperRegisterSchema),
  async (req, res) => {
    res
      .status(201)
      .json(await registerShopper(storefrontParamsSchema.parse(req.params).slug, req.body));
  },
);
shopperRouter.get(store.profile, validateQuery(emptyQuerySchema), async (req, res) => {
  const shopper = await authenticateShopper(req.header("authorization"));
  const { slug } = storefrontParamsSchema.parse(req.params);
  res.json(await getShopperProfile(slug, shopper));
});
shopperRouter.put(
  store.profile,
  validateQuery(emptyQuerySchema),
  validateBody(saveOnlineShopperProfileSchema),
  async (req, res) => {
    const shopper = await authenticateShopper(req.header("authorization"));
    const { slug } = storefrontParamsSchema.parse(req.params);
    res.json(await saveShopperProfile(slug, shopper, req.body));
  },
);
shopperRouter.post(
  store.login,
  validateQuery(emptyQuerySchema),
  validateBody(shopperLoginSchema),
  async (req, res) => {
    res.json(await loginShopper(storefrontParamsSchema.parse(req.params).slug, req.body));
  },
);
shopperRouter.post(
  store.quote,
  validateQuery(emptyQuerySchema),
  validateBody(onlineCheckoutSchema),
  async (req, res) => {
    const shopper = await authenticateShopper(req.header("authorization"));
    res.json(await quoteCheckout(storefrontParamsSchema.parse(req.params).slug, shopper, req.body));
  },
);
shopperRouter.post(
  store.orders,
  validateQuery(emptyQuerySchema),
  validateBody(onlineOrderSubmitSchema),
  async (req, res) => {
    const shopper = await authenticateShopper(req.header("authorization"));
    res
      .status(201)
      .json(
        await submitOnlineOrder(storefrontParamsSchema.parse(req.params).slug, shopper, req.body),
      );
  },
);
shopperRouter.get(store.orders, async (req, res) => {
  const shopper = await authenticateShopper(req.header("authorization"));
  const { slug } = storefrontParamsSchema.parse(req.params);
  res.json(await listShopperOrders(slug, shopper, shopperOrdersQuerySchema.parse(req.query)));
});
const shopperOrderParams = storefrontParamsSchema.merge(onlineOrderParamsSchema);
shopperRouter.get(store.order, validateQuery(emptyQuerySchema), async (req, res) => {
  const shopper = await authenticateShopper(req.header("authorization"));
  const { slug, id } = shopperOrderParams.parse(req.params);
  res.json(await getShopperOrder(slug, shopper, id));
});

const orders = apiRoutes.onlineOrders;
const orderReaders = requireRole("owner", "manager");
const owner = requireRole("owner");
merchantOrdersRouter.get(orders.collection, orderReaders, async (req, res) => {
  res.json(
    await listMerchantOrders(requireContext(req), merchantOnlineOrdersQuerySchema.parse(req.query)),
  );
});
merchantOrdersRouter.get(
  orders.byId,
  orderReaders,
  validateQuery(emptyQuerySchema),
  async (req, res) => {
    res.json(
      await getMerchantOrder(requireContext(req), onlineOrderParamsSchema.parse(req.params).id),
    );
  },
);
merchantOrdersRouter.post(
  orders.cancel,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(onlineOrderCancelSchema),
  async (req, res) => {
    res.json(
      await cancelMerchantOrder(
        requireContext(req),
        onlineOrderParamsSchema.parse(req.params).id,
        req.body,
      ),
    );
  },
);
merchantOrdersRouter.post(
  orders.invoicePreview,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(onlineInvoicePreviewSchema),
  async (req, res) => {
    res.json(
      await previewOrderInvoice(
        requireContext(req),
        onlineOrderParamsSchema.parse(req.params).id,
        req.body,
      ),
    );
  },
);
merchantOrdersRouter.post(
  orders.invoice,
  owner,
  validateQuery(emptyQuerySchema),
  validateBody(onlineInvoiceSubmitSchema),
  async (req, res) => {
    res
      .status(201)
      .json(
        await postOrderInvoice(
          requireContext(req),
          onlineOrderParamsSchema.parse(req.params).id,
          req.body,
        ),
      );
  },
);
