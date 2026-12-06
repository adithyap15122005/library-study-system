"""Store the review focus from failed pathway quizzes."""

from alembic import op
import sqlalchemy as sa


revision = "0005_study_compass"
down_revision = "0004_pathway_quizzes"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("quiz_attempt", sa.Column("review_focus", sa.JSON(none_as_null=True)))


def downgrade():
    op.drop_column("quiz_attempt", "review_focus")
