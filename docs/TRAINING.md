# Training drills

Use the demo PINs: **Noel 1234** (manager), **Sam 2222** (cashier), **Bailey 3333** (barista). Sign out with the lock icon to switch roles. Do the drills on a phone, a tablet and a laptop to feel how the same task changes with the screen.

Tip for two-person practice: run the server (`make run`), put one device on **Register** and the other on **Bar**.

## Drill 1: the perfect order (Cashier)

1. Large oat flat white, extra shot, extra hot, name "Alex", takeaway.
2. Add a butter croissant, toasted.
3. Charge with a card (tap). Read the order back to the customer before completing.
4. Check the **Bar** tab: does the ticket read clearly for the barista?

## Drill 2: cash handling

1. Open a shift with a **$100.00** float (More → Cash drawer).
2. Sell a $7.20 coffee, customer hands over $50. Say the change out loud before you tap Complete.
3. Sell something where the customer gives the exact amount.
4. End of day: count the drawer, close the shift. Is the variance zero? Cause a mistake on purpose (type the wrong count) and see how it is recorded.

## Drill 3: dine-in and split bills (Cashier)

1. Dine-in, table 7, three coffees and a brunch.
2. Use **Save open** and carry on serving someone else, then find the tab under **Orders → Unpaid**.
3. Pay in thirds: "1 of 3" three times (two on card, one cash). Watch the balance fall to zero.

## Drill 4: when things go wrong

- **Card declined:** set the terminal to _Decline_, charge, then take cash instead.
- **Wrong drink:** pay for an order, then try to refund as the cashier (blocked), sign in as manager and refund with a reason.
- **Customer changed their mind before paying:** void the open order with a reason.
- **Discount request:** cashier gives 10% staff discount (allowed), then 50% (blocked, needs a manager).

## Drill 5: running out of things

1. As Noel (manager): **Menu → Options → Milk**, open _Oat_ and turn off _Available_.
2. As Bailey (barista): **Menu**, flip the switch on _Butter Croissant_ to mark it sold out.
3. As Sam (cashier) try to sell both. What does the register tell you? How would you explain it to a customer?
4. Restock them.

## Drill 6: the rush

Tap **More → Practice rush: add 8 orders** (or ring orders yourself), then work the **Bar** as the barista: start, ready, collected. Watch the timers turn amber then red. Which orders did you prioritise and why?

## Drill 7: read the numbers (Manager)

After a few drills open **Reports**. Reconcile: total sales vs cash + card, tax vs total ÷ 11 (GST inclusive at 10%), tips, refunds. Change tax mode to _added on top_ in **More → Business settings** and ring the same order. What changed on the invoice?

## Drill 8: build your own menu (Manager)

Add a category _Specials_, an item _Pumpkin Spice Latte_ with Size and Milk required, a new option group _Sweetener_ (honey +30c, stevia, none), and a $1 "own cup" discount if it is missing. Order it from the phone.

## Drill 9: scored scenarios

Open **More -> Training**, pick a scenario, ring the order exactly as the customer asked, pay it, then press **Check my order**. You get a score, stars and a line-by-line list of what you got wrong. Repeat until the beginner scenarios are three stars and under their time target, then try the advanced one (regular customer with stamps).

## Drill 10: partial refund and credit note (Manager)

Sell two different drinks, then **Orders -> the order -> Refund** and refund one of them with a reason. Open the credit note and check: does the tax shown equal the tax that was charged for that drink? Refund the other drink too and confirm the two credit notes add up to the invoice. Run **Tax check** on the credit note.

## Drill 11: tax invoice rules

In **More -> Business settings** pick a region (AU, NZ, UK, US, EU) and enter a tax ID. Ring a sale above the full invoice threshold and run **Tax check**. Remove the business tax ID and run it again. Add a customer with a business tax ID, attach them at the register, and see what changes on the invoice. Which details does each region require, and why?

## Drill 12: stock and the reorder list

Turn on **Track stock** for Oat milk (an option) and one pastry, set a small par level, then sell until they run low. Use **More -> Inventory** to record a delivery, a waste event and a stock count. Does the reorder list match par minus on-hand?

## Drill 13: card terminal

Pay by card using each test card and entry method. Over the contactless limit the terminal asks for the PIN (training PIN: 1234). Try insufficient funds, expired and stolen cards. What do you tell the customer, and what must you never say?

## Drill 14: end of day

Open **Reports -> End-of-day (Z) report**. Reconcile takings, tax, refunds and drawer variance, check the invoice sequence has no gaps, then print it on the virtual printer (set the printer host to `virtual` in settings).

## Glossary

- **86 / 86'd**: out of stock, remove from sale.
- **Ticket**: the order slip the bar/kitchen works from.
- **Float**: starting cash in the drawer.
- **Tender**: the money the customer hands over; **change** is tender minus amount due.
- **Void**: cancel an order before payment. **Refund**: give money back after payment.
- **Open tab**: an order that has been rung up but not paid yet (dine-in).
- **Comp**: free item given by the venue (a 100% manager discount).
- **Variance**: counted cash minus expected cash at close.
- **GST/VAT inclusive**: the displayed price already contains tax; **exclusive** (US sales tax) adds it at the end.
- **Modifier**: an option on an item (size, milk, shot, syrup).
- **Z report**: end-of-day report that closes the trading day's figures.
- **Credit / adjustment note**: the document that reverses all or part of an invoice after a refund.
- **Par level**: the stock you aim to have on the shelf; reorder up to it.
- **Stamp card**: loyalty scheme where each eligible drink earns a stamp.
- **ESC/POS**: the command language of thermal receipt printers.
- **Pour**/**shot**: espresso measure; extra shots are priced as modifiers.
