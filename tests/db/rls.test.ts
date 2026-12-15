import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createDb, createUser, type Db } from "./harness";

let db: Db;
let alice: { id: string; email: string };
let bob: { id: string; email: string };
let eve: { id: string; email: string };
let hid: string;

const q = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  db.query<T>(sql, params).then((r) => r.rows);

beforeAll(async () => {
  db = await createDb();
  alice = await createUser(db, "Alice");
  bob = await createUser(db, "Bob");
  eve = await createUser(db, "Eve");
  hid = await asUser(db, alice.id, async () =>
    (await q<{ id: string }>("select public.create_household('Culver home', 8.9) as id"))[0].id,
  );
});

describe("households", () => {
  it("creates profile and preferences on sign-up", async () => {
    const rows = await asUser(db, alice.id, () => q("select display_name from profiles where id = $1", [alice.id]));
    expect(rows[0]).toMatchObject({ display_name: "alice" });
  });

  it("makes the creator owner and seeds default categories", async () => {
    await asUser(db, alice.id, async () => {
      expect(await q("select role from household_members where household_id = $1", [hid])).toEqual([{ role: "owner" }]);
      expect((await q("select * from grocery_categories where household_id = $1", [hid])).length).toBe(12);
    });
  });

  it("hides a household from non-members", async () => {
    expect(await asUser(db, eve.id, () => q("select * from households where id = $1", [hid]))).toEqual([]);
    expect(await asUser(db, eve.id, () => q("select * from grocery_categories where household_id = $1", [hid]))).toEqual([]);
  });

  it("blocks non-members from joining directly", async () => {
    await expect(
      asUser(db, eve.id, () => q("insert into household_members (household_id, user_id, role) values ($1, $2, 'owner')", [hid, eve.id])),
    ).rejects.toThrow();
  });
});

describe("invitations", () => {
  let token: string;

  it("lets the owner invite by email", async () => {
    token = await asUser(db, alice.id, async () =>
      (await q<{ token: string }>(
        "insert into household_invitations (household_id, email, invited_by) values ($1, $2, $3) returning token",
        [hid, bob.email, alice.id],
      ))[0].token,
    );
    expect(token).toHaveLength(64);
  });

  it("rejects the invitation for a different email", async () => {
    await expect(asUser(db, eve.id, () => q("select public.accept_invitation($1)", [token]))).rejects.toThrow(/different email/);
  });

  it("accepts for the invited user, once", async () => {
    await asUser(db, bob.id, () => q("select public.accept_invitation($1)", [token]));
    const rows = await asUser(db, bob.id, () => q("select role from household_members where household_id = $1 and user_id = $2", [hid, bob.id]));
    expect(rows).toEqual([{ role: "member" }]);
    await expect(asUser(db, bob.id, () => q("select public.accept_invitation($1)", [token]))).rejects.toThrow(/already used/);
  });

  it("does not let members invite", async () => {
    await expect(
      asUser(db, bob.id, () => q("insert into household_invitations (household_id, invited_by) values ($1, $2)", [hid, bob.id])),
    ).rejects.toThrow();
  });

  it("rejects expired invitations", async () => {
    const t = await asUser(db, alice.id, async () =>
      (await q<{ token: string }>(
        "insert into household_invitations (household_id, invited_by, expires_at) values ($1, $2, now() - interval '1 day') returning token",
        [hid, alice.id],
      ))[0].token,
    );
    await expect(asUser(db, eve.id, () => q("select public.accept_invitation($1)", [t]))).rejects.toThrow(/expired/);
  });
});

describe("roles", () => {
  it("stops a member from promoting themselves", async () => {
    await expect(
      asUser(db, bob.id, () => q("update household_members set role = 'admin' where household_id = $1 and user_id = $2", [hid, bob.id])),
    ).rejects.toThrow(/only owners and admins/);
  });

  it("keeps the last owner", async () => {
    await expect(
      asUser(db, alice.id, () => q("delete from household_members where household_id = $1 and user_id = $2", [hid, alice.id])),
    ).rejects.toThrow(/last owner/);
  });

  it("lets the owner promote a member to admin", async () => {
    await asUser(db, alice.id, () => q("update household_members set role = 'admin' where household_id = $1 and user_id = $2", [hid, bob.id]));
    const rows = await asUser(db, bob.id, () => q("select role from household_members where user_id = $1", [bob.id]));
    expect(rows).toEqual([{ role: "admin" }]);
  });

  it("does not let an admin make themselves owner", async () => {
    await expect(
      asUser(db, bob.id, () => q("update household_members set role = 'owner' where household_id = $1 and user_id = $2", [hid, bob.id])),
    ).rejects.toThrow(/owner role/);
  });
});

describe("lists and items", () => {
  let sharedList: string;
  let privateList: string;

  beforeAll(async () => {
    sharedList = await asUser(db, alice.id, async () =>
      (await q<{ id: string }>("insert into grocery_lists (household_id, owner_id, name, kind) values ($1, $2, 'Weekly', 'weekly') returning id", [hid, alice.id]))[0].id,
    );
    privateList = await asUser(db, alice.id, async () =>
      (await q<{ id: string }>("insert into grocery_lists (household_id, owner_id, name, visibility) values ($1, $2, 'Gift ideas', 'private') returning id", [hid, alice.id]))[0].id,
    );
  });

  it("shares household lists and stamps who added items", async () => {
    await asUser(db, bob.id, () => q("insert into grocery_list_items (list_id, household_id, name, estimated_price) values ($1, $2, 'Diet Coke', 7.99)", [sharedList, hid]));
    const rows = await asUser(db, alice.id, () => q("select name, added_by from grocery_list_items where list_id = $1", [sharedList]));
    expect(rows).toEqual([{ name: "Diet Coke", added_by: bob.id }]);
  });

  it("forces item household_id to match the list", async () => {
    const other = await asUser(db, eve.id, async () =>
      (await q<{ id: string }>("select public.create_household('Eve house') as id"))[0].id,
    );
    await asUser(db, alice.id, () => q("insert into grocery_list_items (list_id, household_id, name) values ($1, $2, 'Eggs')", [sharedList, other]));
    const rows = await asUser(db, alice.id, () => q("select household_id from grocery_list_items where name = 'Eggs'"));
    expect(rows).toEqual([{ household_id: hid }]);
  });

  it("keeps private lists private from other members", async () => {
    expect(await asUser(db, bob.id, () => q("select * from grocery_lists where id = $1", [privateList]))).toEqual([]);
    await expect(
      asUser(db, bob.id, () => q("insert into grocery_list_items (list_id, household_id, name) values ($1, $2, 'Snoop')", [privateList, hid])),
    ).rejects.toThrow();
  });

  it("logs purchases with the purchaser", async () => {
    await asUser(db, bob.id, () => q("update grocery_list_items set status = 'purchased', actual_price = 6.99 where name = 'Diet Coke'"));
    const item = await asUser(db, alice.id, () => q("select purchased_by from grocery_list_items where name = 'Diet Coke'"));
    expect(item).toEqual([{ purchased_by: bob.id }]);
    const log = await asUser(db, alice.id, () => q("select summary, actor_id from household_activity where action = 'purchased'"));
    expect(log).toEqual([{ summary: "bought Diet Coke", actor_id: bob.id }]);
  });

  it("hides items and activity from outsiders", async () => {
    expect(await asUser(db, eve.id, () => q("select * from grocery_list_items where list_id = $1", [sharedList]))).toEqual([]);
    expect(await asUser(db, eve.id, () => q("select * from household_activity where household_id = $1", [hid]))).toEqual([]);
  });
});

describe("prices", () => {
  it("does not let users claim verified retailer prices", async () => {
    await expect(
      asUser(db, alice.id, () => q("insert into product_prices (household_id, item_name, price, price_source, recorded_by) values ($1, 'Milk', 3.5, 'verified_retailer', $2)", [hid, alice.id])),
    ).rejects.toThrow();
    await asUser(db, alice.id, () => q("insert into product_prices (household_id, item_name, price, price_source, recorded_by) values ($1, 'Milk', 3.5, 'user_entered', $2)", [hid, alice.id]));
  });
});

describe("shopping sessions", () => {
  it("completes a trip into a transaction and price history", async () => {
    const sid = await asUser(db, alice.id, async () =>
      (await q<{ id: string }>("insert into shopping_sessions (household_id, started_by, budget, tax_rate) values ($1, $2, 100, 8.9) returning id", [hid, alice.id]))[0].id,
    );
    const items = JSON.stringify([
      { name: "Bananas", quantity: 1, unit_price: 1.99, line_total: 1.99, price_is_estimate: false },
      { name: "Bread", quantity: 1, unit_price: 3.0, line_total: 3.0, price_is_estimate: true },
    ]);
    await asUser(db, alice.id, () => q("select public.complete_shopping_session($1, 4.99, 0, 4.99, 5.10, $2::jsonb)", [sid, items]));
    const tx = await asUser(db, bob.id, () => q("select amount::text from transactions where shopping_session_id = $1", [sid]));
    expect(tx).toEqual([{ amount: "5.10" }]);
    const prices = await asUser(db, alice.id, () => q("select item_name from product_prices where item_name in ('Bananas','Bread')"));
    expect(prices).toEqual([{ item_name: "Bananas" }]);
    await expect(asUser(db, alice.id, () => q("select public.complete_shopping_session($1, 0, 0, 0, null, '[]')", [sid]))).rejects.toThrow(/already finished/);
  });
});

describe("personal data", () => {
  it("keeps nutrition goals private unless shared", async () => {
    await asUser(db, alice.id, () => q("insert into nutrition_goals (user_id, calories, protein_g) values ($1, 2200, 180)", [alice.id]));
    expect(await asUser(db, bob.id, () => q("select * from nutrition_goals where user_id = $1", [alice.id]))).toEqual([]);
    await asUser(db, alice.id, () => q("update nutrition_goals set share_with_household = true where user_id = $1", [alice.id]));
    expect((await asUser(db, bob.id, () => q("select calories from nutrition_goals where user_id = $1", [alice.id])))).toEqual([{ calories: 2200 }]);
    expect(await asUser(db, eve.id, () => q("select * from nutrition_goals where user_id = $1", [alice.id]))).toEqual([]);
  });

  it("shows allergies to co-members only", async () => {
    await asUser(db, alice.id, () => q("insert into food_restrictions (user_id, kind, label) values ($1, 'allergy', 'Peanuts')", [alice.id]));
    expect((await asUser(db, bob.id, () => q("select label from food_restrictions where user_id = $1", [alice.id])))).toEqual([{ label: "Peanuts" }]);
    expect(await asUser(db, eve.id, () => q("select label from food_restrictions where user_id = $1", [alice.id]))).toEqual([]);
  });

  it("never exposes preferences to others", async () => {
    expect(await asUser(db, bob.id, () => q("select * from user_preferences where user_id = $1", [alice.id]))).toEqual([]);
  });
});

describe("recipes", () => {
  it("saves a recipe atomically and respects private visibility", async () => {
    const recipe = JSON.stringify({ household_id: hid, title: "Protein spread", servings: 5, visibility: "private" });
    const ingredients = JSON.stringify([{ name: "Chocolate whey", quantity: 5, unit: "scoop" }, { name: "PB2", quantity: 10, unit: "tbsp" }]);
    const steps = JSON.stringify(["Mix powders", "Add water slowly", " "]);
    const rid = await asUser(db, alice.id, async () =>
      (await q<{ id: string }>("select public.save_recipe($1::jsonb, $2::jsonb, $3::jsonb) as id", [recipe, ingredients, steps]))[0].id,
    );
    expect((await asUser(db, alice.id, () => q("select count(*)::int as n from recipe_instructions where recipe_id = $1", [rid])))[0]).toEqual({ n: 2 });
    expect(await asUser(db, bob.id, () => q("select * from recipes where id = $1", [rid]))).toEqual([]);
    expect(await asUser(db, bob.id, () => q("select * from recipe_ingredients where recipe_id = $1", [rid]))).toEqual([]);
  });
});

describe("meal plan", () => {
  it("shares the plan with members only and blocks other households' private recipes", async () => {
    await asUser(db, alice.id, () =>
      q("insert into meal_plan_entries (household_id, plan_date, slot, title, assigned_to) values ($1, '2026-12-16', 'breakfast', 'Rice cakes', array[$2::uuid])", [hid, alice.id]),
    );
    expect((await asUser(db, bob.id, () => q("select title, created_by from meal_plan_entries where household_id = $1", [hid])))).toEqual([
      { title: "Rice cakes", created_by: alice.id },
    ]);
    expect(await asUser(db, eve.id, () => q("select * from meal_plan_entries where household_id = $1", [hid]))).toEqual([]);
    const privateRecipe = (await asUser(db, alice.id, () => q<{ id: string }>("select id from recipes where visibility = 'private' limit 1")))[0].id;
    await expect(
      asUser(db, bob.id, () => q("insert into meal_plan_entries (household_id, plan_date, slot, title, recipe_id) values ($1, '2026-12-17', 'dinner', 'Sneaky', $2)", [hid, privateRecipe])),
    ).rejects.toThrow();
  });
});
