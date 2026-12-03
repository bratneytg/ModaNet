import { loginSchema, refreshSchema, registerSchema } from '@modanet/shared';
import { parse } from '../../lib/errors';
import type { AppModule } from '../types';
import { AuthService } from './service';

const authRateLimit = { rateLimit: { max: 10, timeWindow: '1 minute' } };

export const authModule: AppModule = {
  name: 'auth',
  prefix: '/api/auth',
  async routes(app) {
    const service = new AuthService(app.ctx);

    app.post('/register', { config: authRateLimit }, async (req, reply) => {
      const input = parse(registerSchema, req.body);
      return reply.status(201).send(await service.register(input, req.headers['user-agent']));
    });

    app.post('/login', { config: authRateLimit }, async (req) => {
      const input = parse(loginSchema, req.body);
      return service.login(input, req.headers['user-agent']);
    });

    app.post('/refresh', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
      const { refreshToken } = parse(refreshSchema, req.body);
      return service.refresh(refreshToken);
    });

    app.post('/logout', async (req, reply) => {
      const { refreshToken } = parse(refreshSchema, req.body);
      await service.logout(refreshToken);
      return reply.status(204).send();
    });
  },
};
