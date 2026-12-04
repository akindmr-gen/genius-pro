import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException, createParamDecorator } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";

export interface AuthUser { id: string; email: string; name: string; permissions: string[]; merchantId: string | null }

export const IS_PUBLIC = "isPublic";
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const PERMS = "perms";
/** Uç nokta için gereken izinler (hepsi gerekli) */
export const RequirePerms = (...perms: string[]) => SetMetadata(PERMS, perms);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new UnauthorizedException();
    try {
      req.user = this.jwt.verify<AuthUser>(header.slice(7));
    } catch {
      throw new UnauthorizedException();
    }
    const needed = this.reflector.getAllAndOverride<string[]>(PERMS, targets) ?? [];
    const has = new Set<string>(req.user.permissions);
    if (!needed.every((p) => has.has(p))) throw new ForbiddenException("missing_permission");
    return true;
  }
}
