import { apiRoutes, ageingResponseSchema, financialReportQuerySchema, outstandingResponseSchema } from '@pos/contracts';
import { and, eq, isNull } from 'drizzle-orm';
import { Router } from 'express';
import { financialReport } from '../../db/queries/financial-reports.ts';
import { requireCurrentMember } from '../../db/queries/manage-users.ts';
import { businesses } from '../../db/schema/businesses.ts';
import { parties } from '../../db/schema/parties.ts';
import { withTenant } from '../../db/tenant.ts';
import { authenticate } from '../../http/auth.ts';
import { requireContext } from '../../http/context.ts';
import { notFound } from '../../http/errors.ts';
import { validateQuery } from '../../http/validate.ts';

export const reportsRouter: Router = Router();
reportsRouter.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
reportsRouter.use(authenticate);
const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
for (const report of ['outstanding', 'ageing'] as const) {
  reportsRouter.get(apiRoutes.reports[report], validateQuery(financialReportQuerySchema), async (req, res) => {
    const ctx = requireContext(req);
    const query = financialReportQuerySchema.parse(req.query);
    const asOfDate = query.asOfDate ?? calendar.format(new Date());
    const result = await withTenant(ctx.businessId, async tx => {
      const [business] = await tx.select({ id: businesses.id }).from(businesses)
        .where(and(eq(businesses.id, ctx.businessId), isNull(businesses.deletedAt))).for('share');
      if (!business) throw notFound('Business not found');
      await requireCurrentMember(tx, ctx);
      if (query.partyId) {
        const [party] = await tx.select({ id: parties.id }).from(parties).where(and(eq(parties.businessId, ctx.businessId), eq(parties.id, query.partyId)));
        if (!party) throw notFound('Party not found');
      }
      const value = await financialReport(tx, ctx.businessId, { ...query, asOfDate }, report === 'ageing');
      return (report === 'ageing' ? ageingResponseSchema : outstandingResponseSchema).parse(value);
    });
    res.json(result);
  });
}
