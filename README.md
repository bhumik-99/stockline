# Stockline

Stockline is a browser-based demand forecasting and inventory planning workbench. It uses reproducible synthetic daily demand for five products and three warehouses. Select a planning horizon, compare forecasts, and see how supplier delays or a surprise demand surge change stockout risk, fill rate, and replenishment cost.

## Run on your Mac

Requires Node.js 24.

```sh
npm ci
npm run dev
```

Run `npm test` for the simulation tests and `npm run build` to create the production site in `dist/`.

## Try a scenario

1. Select Studio Headphones and East distribution center with a 28-day horizon.
2. Choose **Demand +10%** to stress-test the current replenishment policy.
3. Change the lead time and enable **Compare default** to overlay projected inventory from the default policy under that same demand shock.
4. Open **Demand** to compare the trend forecast and seasonal baseline. Export the daily forecast, receipts, inventory, and lost demand as CSV.

## Model and assumptions

The trend model fits weekday effects and a shared slope using 84 days of history. Eight rolling historical cutoffs compare its weighted absolute percentage error with a seasonal-naive baseline that repeats the last available week. Residuals grouped by forecast lead week provide the illustrative P10–P90 band and 200 reproducible simulation paths.

The inventory model uses daily review with a fixed supplier lead time, a reorder point and an order-up-to quantity. It starts with no inbound orders. Receipts arrive before daily demand, missed demand is lost, and orders placed within the horizon incur an ordering charge even when delivery falls after it. The service target sets a safety buffer using a normal approximation. Stockout probability and expected fill are estimated from independent daily residual draws and can differ from that target. The chart and schedule show a single point scenario. All figures are illustrative and depend on the synthetic data and configured costs.

## GitHub Pages

Push the project to a GitHub repository with a `main` branch. In the repository’s **Settings → Pages → Build and deployment**, select **GitHub Actions**. Run **Deploy Stockline to GitHub Pages** from the Actions tab if the initial push ran before Pages was enabled. The workflow runs the tests, builds the static app, and publishes the result. The site uses relative asset paths and executes the models in the browser.
