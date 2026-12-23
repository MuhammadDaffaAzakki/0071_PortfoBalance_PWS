const pool = require('../config/db');

const findTargetsByUser = async (userId, client = pool) => {
  const result = await client.query(
    `SELECT t.target_id, t.user_id, t.category_id, c.category_name, c.description,
            t.target_percentage, t.drift_tolerance, t.updated_at
     FROM allocation_targets t
     JOIN asset_categories c ON t.category_id = c.category_id
     WHERE t.user_id = $1
     ORDER BY c.category_name ASC`,
    [userId]
  );

  return result.rows;
};

const findExistingCategoryIds = async (categoryIds, client = pool) => {
  if (!categoryIds || categoryIds.length === 0) {
    return [];
  }

  const result = await client.query(
    'SELECT category_id FROM asset_categories WHERE category_id = ANY($1::int[])',
    [categoryIds]
  );

  return result.rows.map((row) => row.category_id);
};

const upsertTargets = async (userId, targets) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const categoryIds = targets.map((item) => item.categoryId);

    if (categoryIds.length === 0) {
      await client.query('DELETE FROM allocation_targets WHERE user_id = $1', [userId]);
    } else {
      await client.query(
        `DELETE FROM allocation_targets
         WHERE user_id = $1 AND NOT (category_id = ANY($2::int[]))`,
        [userId, categoryIds]
      );

      for (const item of targets) {
        await client.query(
          `INSERT INTO allocation_targets (user_id, category_id, target_percentage, drift_tolerance, updated_at)
           VALUES ($1, $2, $3, $4, NOW())
           ON CONFLICT (user_id, category_id)
           DO UPDATE SET
             target_percentage = EXCLUDED.target_percentage,
             drift_tolerance = EXCLUDED.drift_tolerance,
             updated_at = NOW()`,
          [userId, item.categoryId, item.targetPercentage, item.driftTolerance]
        );
      }
    }

    const updatedTargets = await findTargetsByUser(userId, client);
    await client.query('COMMIT');
    return updatedTargets;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {
  findTargetsByUser,
  findExistingCategoryIds,
  upsertTargets
};
