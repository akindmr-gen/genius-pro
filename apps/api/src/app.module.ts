import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { PrismaModule } from "./common/prisma.service";
import { AuditService } from "./common/audit.service";
import { AuthGuard } from "./common/auth";
import { AuthController } from "./modules/auth/auth.controller";
import { DashboardController } from "./modules/dashboard/dashboard.controller";
import { TransactionsController } from "./modules/transactions/transactions.controller";
import { CatalogController } from "./modules/catalog/catalog.controller";
import { FinanceController } from "./modules/finance/finance.controller";
import { ApprovalsController } from "./modules/approvals/approvals.controller";
import { AdminController } from "./modules/admin/admin.controller";
import { OrgsController } from "./modules/orgs/orgs.controller";
import { PayoutsController } from "./modules/payouts/payouts.controller";
import { OpsController } from "./modules/ops/ops.controller";
import { ReportsController } from "./modules/reports/reports.controller";
import { V1Controller } from "./modules/v1/v1.controller";
import { AdminWriteController } from "./modules/admin/admin-write.controller";
import { RiskService } from "./services/risk.service";
import { RoutingService } from "./services/routing.service";
import { WebhookService } from "./services/webhook.service";

@Module({
  imports: [
    PrismaModule,
    JwtModule.register({ global: true, secret: process.env.JWT_SECRET ?? "dev-secret", signOptions: { expiresIn: "12h" } }),
  ],
  controllers: [AuthController, DashboardController, TransactionsController, CatalogController, FinanceController, ApprovalsController, AdminController, OrgsController, PayoutsController, OpsController, ReportsController, V1Controller, AdminWriteController],
  providers: [AuditService, RiskService, RoutingService, WebhookService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
