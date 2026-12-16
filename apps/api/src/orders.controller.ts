import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Res } from '@nestjs/common';
import { parseAdvanceBody, parseCancelBody, parsePlaceBody, parseSoldOutBody } from './body';
import { parse, unwrap } from './http';
import { Store } from './store';

/** The one part of the Express response used here. */
interface StatusSetter {
  status(code: number): unknown;
}

/**
 * Customer side: the shop (menu with sold-out marks), placing an order, that order's status.
 * Stall side: the queue + amounts due, moving a ticket on, cancelling, sold-out marks.
 * No sign-in yet (next increment); the demo shop is synthetic.
 */
@Controller()
export class OrdersController {
  constructor(@Inject(Store) private readonly store: Store) {}

  @Get('shop')
  shop() {
    return this.store.shop();
  }

  /** 201 for a new order; 200 when the same client key + cart was already placed (a retry). */
  @Post('orders')
  async place(@Body() body: unknown, @Res({ passthrough: true }) res: StatusSetter) {
    const placed = unwrap(await this.store.placeOrder(parse(parsePlaceBody, body)));
    res.status(placed.replay ? 200 : 201);
    return placed;
  }

  /** The phone's own order and its tickets (status), by the key it placed the order with. */
  @Get('orders/:clientKey')
  async order(@Param('clientKey') clientKey: string) {
    const { order, tickets } = await this.store.orderByKey(clientKey);
    return { order, tickets };
  }

  @Get('stalls/:stallId/queue')
  stallView(@Param('stallId') stallId: string) {
    return this.store.stallView(stallId);
  }

  @Post('stalls/:stallId/tickets/:ticketId/advance')
  @HttpCode(200)
  async advance(
    @Param('stallId') stallId: string,
    @Param('ticketId') ticketId: string,
    @Body() body: unknown
  ) {
    const to = parse(parseAdvanceBody, body);
    return { ticket: unwrap(await this.store.advance(stallId, ticketId, to)) };
  }

  @Post('stalls/:stallId/tickets/:ticketId/cancel')
  @HttpCode(200)
  async cancel(
    @Param('stallId') stallId: string,
    @Param('ticketId') ticketId: string,
    @Body() body: unknown
  ) {
    const reason = parse(parseCancelBody, body);
    return { ticket: unwrap(await this.store.cancel(stallId, ticketId, reason)) };
  }

  @Put('stalls/:stallId/items/:itemId/sold-out')
  async soldOut(
    @Param('stallId') stallId: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown
  ) {
    return unwrap(await this.store.setSoldOut(stallId, itemId, parse(parseSoldOutBody, body)));
  }
}
