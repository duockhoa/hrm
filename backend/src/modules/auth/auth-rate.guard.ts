import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { getClientIp } from '../network-policies/client-ip';

const limits = {
  login: { ip: 60, account: 10, minutes: 5 },
  send: { ip: 30, account: 3, minutes: 15 },
  verify: { ip: 30, account: 5, minutes: 5 },
};
type Action = keyof typeof limits;
const key = Symbol('auth-rate');
export const LimitAuth = (action: Action) => SetMetadata(key, action);

@Injectable()
export class AuthRateGuard implements CanActivate {
  private readonly buckets = new Map<string, { count: number; until: number }>();
  private nextSweep = 0;

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const action = this.reflector.get<Action>(key, context.getHandler());
    if (!action) return true;
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const now = Date.now();
    if (now >= this.nextSweep) {
      for (const [id, entry] of this.buckets) {
        if (entry.until <= now) this.buckets.delete(id);
      }
      this.nextSweep = now + 60_000;
    }
    const rule = limits[action];
    const consume = (id: string, max: number) => {
      let entry = this.buckets.get(id);
      if (entry && entry.until <= now) {
        this.buckets.delete(id);
        entry = undefined;
      }
      if (!entry && this.buckets.size < 50_000) {
        entry = { count: 0, until: now + rule.minutes * 60_000 };
        this.buckets.set(id, entry);
      }
      if (!entry || entry.count >= max) {
        const wait = Math.ceil(((entry?.until ?? this.nextSweep) - now) / 1000);
        http.getResponse<Response>().setHeader('Retry-After', wait);
        throw new HttpException('Too many requests', 429);
      }
      entry.count++;
    };
    consume(action + ':ip:' + (getClientIp(request) ?? 'unknown'), rule.ip);
    const value = action === 'login' ? request.body?.username : request.body?.email;
    if (action === 'login' && (typeof value !== 'string' || !value.trim() ||
        typeof request.body?.password !== 'string' || !request.body.password)) {
      throw new HttpException('Invalid login data', 400);
    }
    if (typeof value === 'string') {
      const account = value.trim().normalize('NFKC').toLowerCase().slice(0, 320);
      consume(action + ':account:' + account, rule.account);
    }
    return true;
  }
}
