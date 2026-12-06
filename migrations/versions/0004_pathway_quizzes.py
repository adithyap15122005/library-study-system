"""Store pathway assessment attempts and optional staff-authored material."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql


revision = "0004_pathway_quizzes"
down_revision = "0003_featured_reading"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("topics", sa.Column("quiz_material", sa.JSON(none_as_null=True)))
    op.create_table(
        "quiz_attempt",
        sa.Column("challenge_id", mysql.CHAR(32, charset="ascii", collation="ascii_bin"), primary_key=True),
        sa.Column("pathway_topic_id", sa.Integer(), nullable=False),
        sa.Column("attempted_at", mysql.DATETIME(fsp=6), nullable=False),
        sa.Column("correct_answers", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["pathway_topic_id"], ["pathway_topic.pathway_topic_id"],
            name="fk_quiz_attempt_pathway_topic_id_pathway_topic", ondelete="RESTRICT", onupdate="RESTRICT",
        ),
        sa.CheckConstraint("correct_answers BETWEEN 0 AND 15", name=op.f("ck_quiz_attempt_correct_range")),
        mysql_engine="InnoDB", mysql_charset="utf8mb4", mysql_collate="utf8mb4_0900_ai_ci",
    )
    op.create_index("ix_quiz_attempt_step", "quiz_attempt", ["pathway_topic_id", "attempted_at"])


def downgrade():
    op.drop_table("quiz_attempt")
    op.drop_column("topics", "quiz_material")
