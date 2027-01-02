import { Router, type IRouter } from "express";
import healthRouter from "./health";
import userRouter from "./user";
import expensesRouter from "./expenses";
import incomesRouter from "./incomes";
import adminRouter from "./admin";
import subscriptionRouter from "./subscription";
import cmsRouter from "./cms";
import paymentsRouter from "./payments";
import remindersRouter from "./reminders";

const router: IRouter = Router();

router.use(healthRouter);
router.use(cmsRouter);      // public: /categories, /pricing-plans, /settings
router.use(userRouter);
router.use(expensesRouter);
router.use(incomesRouter);
router.use(adminRouter);
router.use(subscriptionRouter);
router.use(paymentsRouter);
router.use(remindersRouter);

export default router;
