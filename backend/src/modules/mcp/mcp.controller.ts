import { All, Controller, Req, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { McpService } from './mcp.service';
import { McpOAuthGuard, type McpRequest } from '../mcp-oauth/oauth.guards';

@ApiExcludeController()
@Controller('mcp')
@UseGuards(McpOAuthGuard)
export class McpController {
  constructor(private readonly mcpService: McpService) {}

  @All()
  handleRequest(@Req() request: McpRequest, @Res() response: Response) {
    return this.mcpService.handleRequest(request, response);
  }
}
