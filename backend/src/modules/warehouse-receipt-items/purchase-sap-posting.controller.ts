import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Req,
  Res,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsDateString, IsHash, Matches, ValidateIf } from 'class-validator';
import type { Request, Response } from 'express';
import {
  warehouseReceiptScopeForUser,
  type ReceiptScopeUser,
} from 'src/access/warehouse-receipt-scope';
import { Permissions } from 'src/decorators/permissions.decorator';
import { jwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { PermissionsGuard } from 'src/guards/permissions.guard';
import { LoginSapReceiptDto } from '../production-orders/dto/login-sap-receipt.dto';
import {
  clearSapReceiptSession,
  readSapReceiptSession,
  saveSapReceiptSession,
  SapReceiptSessionRequired,
} from '../production-orders/sap-receipt-session';
import { PurchaseSapPostingService } from './purchase-sap-posting.service';
import { PurchasePreviewDto } from './dto/purchase-sap-edits.dto';

type UserRequest = Request & { user: ReceiptScopeUser };
const validation = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});
class ConfirmPurchaseDto extends PurchasePreviewDto {
  @IsHash('sha256')
  token!: string;

  @ValidateIf((_, value) => value !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  postingDate?: string;
}

function userId(req: UserRequest) {
  if (warehouseReceiptScopeForUser(req.user).kind !== 'all')
    throw new ForbiddenException();
  return Number(req.user.id);
}

@ApiTags('purchase-goods-receipts')
@UseGuards(jwtAuthGuard, PermissionsGuard)
@Permissions('purchase-goods-receipts.post-sap')
@Controller('purchase-goods-receipts/drafts')
export class PurchaseSapPostingController {
  constructor(private readonly service: PurchaseSapPostingService) {}

  @Get('sap-session')
  @Header('Cache-Control', 'no-store')
  session(@Req() req: UserRequest) {
    const current = readSapReceiptSession(req, userId(req));
    return current
      ? { active: true, username: current.username }
      : { active: false };
  }

  @Post('sap-session')
  @Header('Cache-Control', 'no-store')
  async login(
    @Req() req: UserRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(validation) dto: LoginSapReceiptDto,
  ) {
    const id = userId(req);
    const result = await this.service.login(dto.username, dto.password);
    return saveSapReceiptSession(
      req,
      res,
      id,
      dto.username,
      result.session,
      result.timeoutMinutes,
    );
  }

  private async execute<T>(
    req: UserRequest,
    res: Response,
    run: (
      session: NonNullable<ReturnType<typeof readSapReceiptSession>>,
    ) => Promise<T>,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    const session = readSapReceiptSession(req, userId(req));
    if (!session) throw new SapReceiptSessionRequired();
    try {
      return await run(session);
    } catch (error) {
      if (error instanceof SapReceiptSessionRequired)
        clearSapReceiptSession(req, res);
      throw error;
    }
  }

  @Post(':docEntry/sap-preview')
  preview(
    @Req() req: UserRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('docEntry', ParseIntPipe) entry: number,
    @Body(validation) dto: PurchasePreviewDto,
  ) {
    return this.execute(req, res, (session) =>
      this.service.preview(entry, session, dto.lines, dto.etag),
    );
  }

  @Post(':docEntry/sap-post')
  post(
    @Req() req: UserRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('docEntry', ParseIntPipe) entry: number,
    @Body(validation) dto: ConfirmPurchaseDto,
  ) {
    return this.execute(req, res, (session) =>
      this.service.post(
        entry,
        dto.token,
        Number(req.user.id),
        session,
        dto.lines,
        dto.postingDate,
      ),
    );
  }

  @Post(':docEntry/sap-reconcile')
  reconcile(
    @Req() req: UserRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('docEntry', ParseIntPipe) entry: number,
  ) {
    return this.execute(req, res, (session) =>
      this.service.reconcile(entry, session),
    );
  }
}
